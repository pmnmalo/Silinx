// The synthesis's refusals in Portuguese (#9654, web/js/i18n-synth.js): every fail(…) text of
// packages/silinx-hdl/src/synth-*.js, read from the code (its ternaries' branches apart, its other ${…} filled), alone and
// with its line; a new one with no Portuguese fails. The refusals of real designs, exactly; how each reaches the user: a
// process's line of the console, the Errors tab's entry, the process's result, a bench's device's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './ui/core-hooks.js';
import { expression, textsOf } from './tool-reasons.js';
import { compile, elaborate } from '../core/compile.js';
import { toVerilog } from '../core/synth-verilog.js';
import { flowFrontEnd } from '../core/synth-front.js';
import { ISE_HINT } from '../packages/silinx-fpga/src/open-flow-core.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;

// (an English word of a sentence; the names, the quoted keywords and Verilog's own words left out first)
const ENGLISH = /\b(?:the|its|not|of|is|are|to|by|or|and|with|without|that|which|cannot|be|synthesized|supported|synthesis|used|only|outside|inside|before|after|here|line|write|assignment|statements?|expression|reads?|value|test bench)\b/i;
const NAMES = /'[^']*'|"[^"]*"|\bREAL\b|\((?:[^()]* )?to(?: [^()]*)?\)$/g;   // (the last one a VHDL range, `(0 to 7)`)
const portuguese = (en) => {
  const pt = t(en);
  assert.notEqual(pt, en, `no Portuguese: ${en}`);
  assert.doesNotMatch(pt.replace(NAMES, ''), ENGLISH, `${en}\n${pt}`);
  return pt;
};

const DIR = path.join(ROOT, 'packages', 'silinx-hdl', 'src');
const sources = fs.readdirSync(DIR).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(DIR, f), 'utf8'));

/** The texts that a fail(…) of a variable or of a node's field, `e`, may say (fail(n.against, n)), from where they are written: each `against = …` of
 *  the front end, a text or what the function it calls gives (againstMessage(…)). null when `e` is no such name. */
function keptTexts(e, fill, all) {
  const name = /^(?:\w+\.)*(\w+)$/.exec(e)?.[1];
  if (!name) return null;
  const given = (n) => all.flatMap((src) => [...src.matchAll(new RegExp(`(?:\\bconst |, )${n} = `, 'g'))].map((m) => expression(src, m.index + m[0].length)));
  const texts = (x) => textsOf(x.replace(/^\(([\s\S]*)\)$/, '$1'), () => fill).filter((s) => s !== fill && / /.test(s));
  const made = (f) => all.flatMap((src) => [...src.matchAll(new RegExp(`\\bconst ${f} = \\(.*?\\) => `, 'g'))].flatMap((m) => texts(expression(src, m.index + m[0].length))));
  return [...new Set(given(name).flatMap((x) => { const own = texts(x); return own.length ? own : [...x.matchAll(/\b(\w+)\(/g)].flatMap((m) => made(m[1])); }))];
}

/** The texts of the fail(…) calls of `src`: [{ line, text }]; `fill` what a ${…} that is no text is filled with
 *  ('': only one the code itself may leave empty, `… || ''`). */
function refusals(src, fill, all = sources) {
  const out = [], code = src.split('\n').map((l) => (/^\s*\/\//.test(l) ? '' : l)).join('\n');
  // (`${what} cannot be synthesized`: one for each no('<what>'))
  const whats = [...code.matchAll(/\bno\(('(?:[^'\\]|\\.)*')\)/g)].map((m) => m[1]);
  for (const m of code.matchAll(/\bfail\(/g)) {
    const e = expression(code, m.index + m[0].length), line = code.slice(0, m.index).split('\n').length;
    const kept = keptTexts(e, fill, all);
    if (kept) { for (const text of kept.length ? kept : [`${e}: no text of it found`]) out.push({ line, text }); continue; }
    const each = e.includes('${what}') ? whats.map((w) => new Map([['what', w]])) : [new Map()];
    for (const consts of each) for (const text of textsOf(e, (x) => fill || (/\|\| ''$/.test(x) ? '' : 'x1'), consts)) out.push({ line, text });
  }
  return out;
}

test('#9654 every refusal of the synthesis has its Portuguese, alone and with its line, whatever its names', () => {
  const dir = path.join(ROOT, 'packages', 'silinx-hdl', 'src'), missing = [], seen = new Set();
  for (const f of fs.readdirSync(dir).filter((x) => /^synth-.*\.js$/.test(x))) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const fill of ['x1', '\\a b\\', '"+"', '']) for (const { line, text } of refusals(src, fill)) {
      if (fill === 'x1') seen.add(text);
      try {
        const pt = portuguese(text);
        assert.equal(t(`${text} (line 12)`), `${pt} (linha 12)`);
        if (fill === 'x1') assert.equal(pt.split('x1').length, text.split('x1').length, `its names kept: ${text}\n${pt}`);
      } catch (e) { missing.push(`${f}:${line}: ${e.message}`); }
    }
  }
  assert.ok(seen.size >= 60, `${seen.size} texts`);
  assert.deepEqual(missing, []);
});

test('#11745 a refusal kept in a variable or a field is read where it is written, and one found nowhere fails', () => {
  const said = ["slice x1 x1 x1 of 'x1' against its direction (downto)", "slice x1 x1 x1 of 'x1' against its direction (to)",
    "slice x1 x1 x1 of 'x1' against its direction (x1 downto x1)", "slice x1 x1 x1 of 'x1' against its direction (x1 to x1)"];
  for (const e of ['n.against', 'against']) assert.deepEqual(refusals(`fail(${e}, n);`, 'x1').map((r) => r.text).sort(), said);
  const all = ["const why = a && whyOf(b), c = 1;\nconst whyOf = (x, y) => (x ? null\n  : `a gizmo ${x.name} here`);", "f(1), why = b ? 'no gizmo, none' : null;"];
  assert.deepEqual(refusals('if (x.why) fail(x.why, x);', 'x1', all).map((r) => r.text), ['a gizmo x1 here', 'no gizmo, none']);
  assert.deepEqual(refusals('fail(other, x);', 'x1', all).map((r) => r.text), ['other: no text of it found']);
  assert.throws(() => portuguese('other: no text of it found'), /no Portuguese/);
});

test('#9654 the check itself: a new refusal is found, its branches apart, and fails with no Portuguese', () => {
  const src = "const no = what => () => fail(`${what} cannot be synthesized`, p);\nno('a gizmo');\n// fail('a comment', n)\nif (a) fail(b ? `a gizmo ${n.name || ''} here` : 'no gizmo, none', n);";
  assert.deepEqual(refusals(src, 'x1').map((r) => r.text), ['a gizmo cannot be synthesized', 'a gizmo x1 here', 'no gizmo, none']);
  assert.throws(() => portuguese('a gizmo x1 here'), /no Portuguese/);
});

const refused = (lang, text, top) => {
  const lib = compile([{ path: `a.${lang === 'vhdl' ? 'vhd' : 'v'}`, lang, text }]), design = elaborate(lib, top);
  assert.deepEqual([...lib.errors, ...design.diags].filter((d) => d.severity === 'error').map((d) => d.message), []);
  try { toVerilog(design); } catch (e) { return e.message; }
  return assert.fail('not refused');
};
const V = (body, ports = 'input clk, input d, output reg q') => refused('verilog', `module m(${ports});\n${body}\nendmodule`, 'm');
const VHDL = (body) => refused('vhdl', `library ieee; use ieee.std_logic_1164.all;
entity m is port (clk, rst, d : in std_logic; q : out std_logic); end m;
architecture a of m is begin
${body}
end a;`, 'm');

test('#9654 the refusals of real designs, exactly', () => {
  const said = [
    [V('initial begin q = 0; #5 q = 1; end'), 'a process with waits cannot be synthesized (line 2)', 'um processo com esperas não pode ser sintetizado (linha 2)'],
    [V('always @(posedge clk or d) q <= d;'), 'an event list mixing edges and levels (line 2)', 'uma lista de eventos que mistura flancos e níveis (linha 2)'],
    [V('integer n = d; always @(posedge clk) q <= n[0];'), 'an initializer that reads the input d (evaluated once, at time 0) cannot be synthesized (line 2)',
      'um valor inicial que lê a entrada d (avaliado uma só vez, no instante 0) não pode ser sintetizado (linha 2)'],
    [VHDL("process (clk) begin if rising_edge(clk) then q <= d; else q <= '0'; end if; end process;"),
      'statements after the clock edge branch (elsif / else after rising_edge) (line 4)', 'instruções depois do ramo do flanco de relógio (elsif / else depois de rising_edge) (linha 4)'],
  ];
  // (a slice against its vector's direction, #11745: of a name, of a value with none)
  const slice = (x) => refused('vhdl', `library ieee; use ieee.std_logic_1164.all;
entity m is port (d : in std_logic_vector(7 downto 0); q : out std_logic_vector(3 downto 0)); end m;
architecture a of m is
function f(v : std_logic_vector(7 downto 0)) return std_logic_vector is begin return ${x}; end f;
begin
q <= f(d);
end a;`, 'm');
  said.push([slice('v(0 to 3)'), "slice 0 to 3 of 'v' against its direction (7 downto 0)", "fatia 0 to 3 de 'v' no sentido contrário ao seu (7 downto 0)"]);
  for (const [name, pt] of [['the value', 'o valor'], ['the result', 'o resultado'], ['v', 'v']]) {
    const en = `slice i to i + 3 of '${name}' against its direction (7 downto 0)`, is = `fatia i to i + 3 de '${pt}' no sentido contrário ao seu (7 downto 0)`;
    said.push([en, en, is], [`synthesis failed: ${en} (line 12)`, `synthesis failed: ${en} (line 12)`, `a síntese falhou: ${is} (linha 12)`]);
  }
  for (const [en, expected, pt] of said) {
    assert.equal(en, expected);
    assert.equal(t(en), pt);
  }
});

// the console's own appText and choice of lines (web/js/console.js: read from it, the module needs the page)
const src = fs.readFileSync(path.join(ROOT, 'web', 'js', 'console.js'), 'utf8');
const { appText, ownProcessLine, TAGGED } = new Function('t', `${src.slice(src.indexOf('const TAGGED = '), src.indexOf('// (the language changed: the lines drawn again')).replace('export function', 'function')}
return { appText, ownProcessLine, TAGGED };`)(t);

test('#9654 the refusal as it reaches the user: the console\'s line, the Errors tab\'s entry, the process\'s result, a device\'s', () => {
  const en = 'an event list mixing edges and levels (line 2)', pt = 'uma lista de eventos que mistura flancos e níveis (linha 2)';
  const line = `ERROR:Silinx - synthesis failed: ${en}`;
  assert.ok(ownProcessLine(line));
  assert.equal(appText(line), `ERROR:Silinx - a síntese falhou: ${pt}`);
  assert.equal(appText(line).replace(TAGGED, '$2').trim(), `a síntese falhou: ${pt}`);   // (its entry: its tool in a place of its own, as in English)
  assert.equal(appText(`\nProcess failed: Silinx toolchain failed: synthesis failed: ${en}`.trim()), `O processo falhou: a Toolchain Silinx falhou: a síntese falhou: ${pt}`);
  const device = `ERROR: fpga: Silinx toolchain failed: synthesis failed: ${en}`;
  assert.ok(ownProcessLine(device));
  assert.equal(appText(device), `ERROR: fpga: a Toolchain Silinx falhou: a síntese falhou: ${pt}`);
  // the line after it
  assert.ok(ownProcessLine(ISE_HINT));
  assert.equal(appText(ISE_HINT), 'A Toolchain Silinx ainda não suporta isto.');
  // an initial block's own error, as the simulator says it; Yosys's own words: as they are, after Silinx's
  assert.equal(t('initial block: index 9 out of range 0 to 3 (line 3)'), 'bloco initial: índice 9 fora dos limites 0 to 3 (linha 3)');
  assert.equal(appText('ERROR:Silinx - synthesis failed: Yosys: out of memory'), 'ERROR:Silinx - a síntese falhou: Yosys: out of memory');
  // a tool's other lines are not the interface's
  for (const l of ['ERROR:Xst:528 - synthesis failed: x', 'WARNING:Silinx - synthesis failed: x', 'ERROR:Silinx - the design has errors', 'ERROR: synthesis failed: x']) assert.ok(!ownProcessLine(l), l);
});

test('#9654 the flow front end gives the refusal its line names', () => {
  const fe = flowFrontEnd([{ path: 'a.v', lang: 'verilog', text: 'module m(input clk, input d, output reg q);\nalways @(posedge clk or d) q <= d;\nendmodule' }], 'm');
  assert.deepEqual(fe.errors, []);
  assert.throws(() => fe.input(), (e) => t(e.message) === 'uma lista de eventos que mistura flancos e níveis (linha 2)');
});

test('#10695 the functions that call themselves, as a crash of Yosys names them, in Portuguese: one, two and three', () => {
  const f = (n) => `function ${n}(v : std_logic_vector; n : natural) return std_logic_vector is begin if n = 0 then return v; end if; return ${n}(v(0) & v(v'left downto 1), n - 1); end ${n};`;
  const design = elaborate(compile([{ path: 'a.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity m is port (c : in std_logic_vector(3 downto 0); k : in std_logic_vector(9 downto 0); y, z : out std_logic_vector(3 downto 0)); end m;
architecture a of m is
${f('f')}
${f('g')}
signal j : integer;
begin
j <= to_integer(unsigned(k)); y <= f(c, j); z <= g(c, j);
end a;` }]), 'm');
  const { recursive } = toVerilog(design), rest = 'calls itself more times than the synthesis can tell: write it with a loop, or give its integer argument a range of 128 values at most';
  assert.deepEqual(recursive, [`'f' (a.vhd:4) ${rest}`, `'g' (a.vhd:5) ${rest}`]);
  const pt = 'chama-se a si própria mais vezes do que a síntese consegue determinar: escreva-a com um ciclo, ou dê ao seu argumento inteiro uma gama de 128 valores no máximo';
  assert.equal(t(recursive[0]), `'f' (a.vhd:4) ${pt}`);
  assert.equal(t(`synthesis failed: ${recursive.join('; ')}`), `a síntese falhou: 'f' (a.vhd:4) ${pt}; 'g' (a.vhd:5) ${pt}`);
  assert.equal(t([...recursive, recursive[0]].join('; ')), `'f' (a.vhd:4) ${pt}; 'g' (a.vhd:5) ${pt}; 'f' (a.vhd:4) ${pt}`);
});

test('#10732 the warnings of an out parameter not assigned on every path, in Portuguese, with their line', () => {
  for (const [en, pt] of [["its type's first value", 'fica então com o primeiro valor do seu tipo, não com o que tinha antes da chamada'],
    ['its value of the last call in the simulation', 'fica então, na simulação, com o valor da última chamada, não com o que tinha antes da chamada']]) {
    assert.equal(t(`procedure p: its out parameter 'r' is not assigned on every path: it is then ${en}, not the one it had before the call (line 11)`),
      `procedimento p: o seu parâmetro out 'r' não é atribuído em todos os caminhos: ${pt} (linha 11)`);
  }
});

test('#10882 an input buffer\'s pin read elsewhere, refused in Portuguese with its line', () => {
  assert.equal(t('synthesis failed: Port <io[2]> has illegal connections. This port is connected to an input buffer (u_x, IBUFG) and other components: read the output of the buffer (line 3)'),
    'a síntese falhou: O porto <io[2]> tem ligações ilegais. Está ligado a um buffer de entrada (u_x, IBUFG) e a outros componentes: leia a saída do buffer (linha 3)');
});

test('#10900 two buffers of one pad that do not agree, in Portuguese with their line: two pins refused, of two I/O standards one kept', () => {
  assert.equal(t('synthesis failed: Port <io[2]>: its two buffers are one pad, placed on two pins: M5 (u_x) and N5 (u_y) (line 3)'),
    'a síntese falhou: Porto <io[2]>: os seus dois buffers são um só pad, posto em dois pinos: M5 (u_x) e N5 (u_y) (linha 3)');
  assert.equal(t('Port <io[2]>: its two buffers are one pad, with two I/O standards: LVCMOS33 (u_x) is kept, LVTTL (u_y) is not, unless the UCF gives one (line 3)'),
    'Porto <io[2]>: os seus dois buffers são um só pad, com duas normas de E/S: fica LVCMOS33 (u_x), não LVTTL (u_y), a não ser que o UCF dê uma (linha 3)');
});

test('#10899 the other families\' messages of a pin read beside its pad cell, in Portuguese with their line', () => {
  for (const [en, pt] of [
    ['Port <io>: the CC_IBUF u_y is beside a CC_IOBUF, u_x, which has an input buffer of its own: read the Y of u_x (line 3)', 'Porto <io>: o CC_IBUF u_y está ao lado de um CC_IOBUF, u_x, que tem o seu próprio buffer de entrada: leia o Y de u_x (linha 3)'],
    ['Port <io>: the IBUF u_y is beside an IOBUF, u_x, which has an input buffer of its own: read the O of u_x (line 3)', 'Porto <io>: o IBUF u_y está ao lado de um IOBUF, u_x, que tem o seu próprio buffer de entrada: leia o O de u_x (linha 3)'],
    ['Port <io> is read directly beside x (SB_IO), whose own input has a register or a latch (PIN_TYPE): read the pin through x alone (line 2)',
      'O porto <io> é lido diretamente ao lado de x (SB_IO), cuja entrada tem um registo ou um latch (PIN_TYPE): leia o pino só através de x (linha 2)'],
    ['Ports <r>, <io[1]> are one net, that of x (OBUFT): connect x to the port that is its pin, by name (line 2)', 'Os portos <r>, <io[1]> são uma só ligação, a de x (OBUFT): ligue x, pelo nome, ao porto que é o seu pino (linha 2)'],
  ]) assert.equal(t(`synthesis failed: ${en}`), `a síntese falhou: ${pt}`);
  const two = f => `Port <io>: its two buffers are one pad, with two I/O standards: LVCMOS33 (x) is kept, LVTTL (y) is not, unless ${f} one (line 3)`;
  const pt = f => `Porto <io>: os seus dois buffers são um só pad, com duas normas de E/S: fica LVCMOS33 (x), não LVTTL (y), a não ser que ${f} uma (linha 3)`;
  assert.deepEqual([t(two('the XDC gives')), t(two('the constraints give'))], [pt('o XDC dê'), pt('as restrições deem')]);
});

test('#10757 the messages of an instantiated pull, in Portuguese with their line', () => {
  assert.equal(t('synthesis failed: Port <y<1>>: it has both a PULLUP (u.p) and a PULLDOWN (d) (line 3)'), 'a síntese falhou: Porto <y<1>>: tem ao mesmo tempo um PULLUP (u.p) e um PULLDOWN (d) (linha 3)');
  assert.equal(t('u.p: a PULLDOWN on a net inside the device, which has no pull: the net is 1 when nothing drives it, not 0 (line 5)'),
    'u.p: um PULLDOWN numa net dentro do dispositivo, que não tem pull: a net é 1 quando nada a comanda, não 0 (linha 5)');
});

test('#10901 the messages of a pad\'s settings, in Portuguese', () => {
  for (const [en, pt] of [
    ["Port <io<1>>: DRIVE 4 (the UCF's NET) is taken, not DRIVE 8 (u_x, in the source)", 'Porto <io<1>>: fica DRIVE 4 (o NET do UCF), não DRIVE 8 (u_x, no código)'],
    ['Port <io>: PULLUP (INST "x") is taken, not KEEPER (the port, in the source)', 'Porto <io>: fica PULLUP (INST "x"), não KEEPER (o porto, no código)'],
    ["Port <io>: its LOC in the source gives 1 pin(s) for 2 bit(s): the first of them the leftmost bit's", 'Porto <io>: o seu LOC no código dá 1 pino(s) para 2 bit(s): o primeiro é o do bit mais à esquerda'],
    ['1 INST statement(s) of the UCF name no I/O buffer of the design (ConstraintSystem:59)', '1 instrução(ões) INST do UCF não têm nenhum buffer de E/S do projeto com esse nome (ConstraintSystem:59)'],
    ['Give the setting to the port instead, NET "<port>", or correct the name of the instance.', 'Dê o valor ao porto, NET "<porto>", ou corrija o nome da instância.'],
    ['port io of p: its DRIVE, LOC is not used: only the ports of the top are pads (line 2)', 'porto io de p: o seu DRIVE, LOC não é usado: só os portos do topo são pads (linha 2)'],
  ]) assert.equal(t(en), pt);
});

test('#11002 an input buffer beside an IOBUF, refused in Portuguese with its line', () => {
  assert.equal(t('synthesis failed: Port <io[2]>: the IBUF u_y is beside an IOBUF, u_x, which has an input buffer of its own: read the O of u_x (line 3)'),
    'a síntese falhou: Porto <io[2]>: o IBUF u_y está ao lado de um IOBUF, u_x, que tem o seu próprio buffer de entrada: leia o O de u_x (linha 3)');
});

test('#2454 the C synthesis report\'s line on local arrays of vectors, in Portuguese: block RAMs, LUTs, registers', () => {
  const en = (what) => `Local arrays of vectors: read and written an element an access; whole vectors would take fewer cycles, but ${what}`;
  const pt = (what) => `Arrays locais de vetores: lidos e escritos um elemento por acesso; com vetores inteiros seriam menos ciclos, mas cerca de ${what} do dispositivo`;
  for (const [a, b] of [["about 4 block RAMs, over half the device's 4", '4 block RAMs, mais de metade das 4'], ["about 1 block RAM, over half the device's 0", '1 block RAM, mais de metade das 0'],
    ["about 961 LUTs, over half the device's 1920", '961 LUTs, mais de metade das 1920'], ["about 961 registers, over half the device's 1920", '961 registos, mais de metade dos 1920']]) assert.equal(t(en(a)), pt(b));
});

test('#11907 the warning of a static task\'s variable that each of two blocks has, in Portuguese, with its line', () => {
  assert.equal(t("task p: its variable 'q' keeps its value from one call to the next, and more than one always block calls it: in the circuit each block has its own (line 2)"),
    "tarefa p: a sua variável 'q' mantém o valor de uma chamada para a seguinte, e mais do que um bloco always a chama: no circuito cada bloco tem a sua (linha 2)");
  // (#12149: an output argument)
  assert.equal(t("task p: its output 'q' keeps its value from one call to the next, and more than one always block calls it: in the circuit each block has its own (line 2)"),
    "tarefa p: a sua saída 'q' mantém o valor de uma chamada para a seguinte, e mais do que um bloco always a chama: no circuito cada bloco tem a sua (linha 2)");
});

test('#12099 what is said of a static function that keeps a value, in Portuguese, with its line', () => {
  const rest = 'keeps its value from one call to the next, and more than one always block or continuous assignment calls it: in the circuit each has its own (line 2)';
  assert.equal(t(`function f: its variable 'q' ${rest}`), "função f: a sua variável 'q' mantém o valor de uma chamada para a seguinte, e mais do que um bloco always ou atribuição contínua a chama: no circuito cada um tem a sua (linha 2)");
  assert.equal(t(`function f: its result ${rest}`), 'função f: o seu resultado mantém o valor de uma chamada para a seguinte, e mais do que um bloco always ou atribuição contínua a chama: no circuito cada um tem o seu (linha 2)');
  assert.equal(t('function f: it keeps a value from one call to the next, which cannot be synthesized here: assign its result to a variable first, or give it a value on every path (line 3)'),
    'função f: mantém um valor de uma chamada para a seguinte, o que não pode ser sintetizado aqui: atribua primeiro o seu resultado a uma variável, ou dê-lhe um valor em todos os caminhos (linha 3)');
});
