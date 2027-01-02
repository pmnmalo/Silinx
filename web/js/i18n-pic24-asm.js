// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Portuguese of the PIC24's assembler (#10421): the texts of packages/silinx-pic24/src/asm.js and asm-expr.js, which stay
// English there (what the tests and the MCP server read). Looked up by hdlText (web/js/i18n-hdl.js, whose header says how),
// last: an assembly file's marks, Check Syntax, a Build's lines and a refused Try it. Mnemonics, operands, directives and
// names stay as they are. test/i18n-pic24-asm.test.js reads the texts from the code: a new one with no Portuguese fails.
// The dsPIC33's own instructions (src/dspic/asm.js) are of no project's assembly: none of their texts reaches a user.

const PIC24_ASM_PT = {
  // expressions (asm-expr.js)
  'no value': 'falta o valor',
  'a division by 0': 'uma divisão por 0',
  // operands
  'an operand is missing': 'falta um operando',
  'a label or an address expected': 'esperava-se uma etiqueta ou um endereço',
  'a condition expected (C, Z, GT…)': 'esperava-se uma condição (C, Z, GT…)',
  'a register expected': 'esperava-se um registo',
  'a register or an indirect operand expected': 'esperava-se um registo ou um operando indireto',
  'a file register expected': 'esperava-se um endereço da memória de dados (f)',
  "a word's offset is even": 'o deslocamento de uma palavra é par',
  'MUL.UU, .US, .SU or .SS': 'MUL.UU, .US, .SU ou .SS',
  'DIV.S, .U, .SD or .UD': 'DIV.S, .U, .SD ou .UD',
  'MOV: WREG only in MOV WREG, f and MOV f, WREG': 'MOV: WREG só em MOV WREG, f e em MOV f, WREG',
  // directives
  ".org: in the program's section (.text) only": '.org: só na secção do programa (.text)',
  ".data: initialised data needs XC16's startup code: reserve it in .bss and write it in the program":
    '.data: os dados com valor inicial precisam do código de arranque do XC16: reserve-os em .bss e escreva-os no programa',
  ".space: in .bss (the program's words are .word / .pword)": '.space: em .bss (as palavras do programa são .word / .pword)',
  '.equ name, value': '.equ nome, valor',
  // the link
  "__reset is .global but not defined: the program's entry": '__reset é .global mas não está definida: é a entrada do programa',
  "__reset is not .global: XC16's linker would not see the entry": '__reset não é .global: o linker do XC16 não veria a entrada',
  "__DefaultInterrupt is not .global: XC16's linker would use its own": '__DefaultInterrupt não é .global: o linker do XC16 usaria a sua',
};

// (what xc16-as refuses, said at a message's end)
const REFUSES = ' \\(xc16-as refuses it\\)$', RECUSA = ' (o xc16-as recusa-o)';
const takesPt = (list) => list.replace(/\bno suffix\b/, 'nenhum sufixo').replace(/ or /, ' ou ');
const PIC24_ASM_PT_PATTERNS = [
  // expressions (asm-expr.js)
  [/^cannot read '(.*?)' in ([\s\S]*)$/, "não é possível ler '$1' em $2"],
  [/^cannot read '([\s\S]*)'$/, "não é possível ler '$1'"],
  [/^an expression ends too soon: ([\s\S]*)$/, 'uma expressão acaba cedo demais: $1'],
  [/^a '\)' is missing: ([\s\S]*)$/, "falta um ')': $1"],
  [/^no escape (\\[\s\S]*)$/, 'o escape $1 não existe'],
  [/^(\w+\(\)): not supported yet$/, '$1: ainda não suportado'],
  // operands
  [/^not a register: ([\s\S]*)$/, 'não é um registo: $1'],
  [/^(\w+\((\S+)\)): \2 is in the data memory \(\.bss\), not the program's$/, '$1: $2 está na memória de dados (.bss), não na do programa'],
  [/^'(\S+)' is (-?\d+) here, as xc16-as reads it: XC16's p24FJ1024GB610\.inc makes it the position of the register's bit field (\w+), not the register at (0x[0-9a-f]+) \((\w+)\)$/,
    "'$1' é $2 aqui, como o xc16-as o lê: o p24FJ1024GB610.inc do XC16 faz dele a posição do campo de bits $3 do registo, não o registo em $4 ($5)"],
  [/^unknown symbol: ([\s\S]*)$/, 'símbolo desconhecido: $1'],
  [/^(#?\.?\w+) (\S+) not in (-?\d+)\.\.(-?\d+)$/, (m, what, v, lo, hi) => `${what === 'branch' ? 'salto de' : what} ${v} fora de ${lo}..${hi}`],
  [/^(#?\w+) expected$/, (m, what) => `esperava-se ${what}`],
  // instructions
  [/^(\S+): no (#\w+) form$/, '$1: não tem forma com $2'],
  [/^(\w+): 1 to 3 operands$/, '$1: 1 a 3 operandos'],
  [/^(\w+ f, WREG): the second operand is WREG$/, '$1: o segundo operando é WREG'],
  [/^WREG is not (\w+)'s f \(xc16-as refuses it\): (.+) or (.+)$/, 'WREG não é o f de $1 (o xc16-as recusa-o): $2 ou $3'],
  [/^(\w+): no multi-bit form$/, '$1: não tem forma de vários bits'],
  [/^(\w+\.B): no multi-bit form \(a word's only: (.+)\)$/, '$1: não tem forma de vários bits (só a de uma palavra: $2)'],
  [/^(.+): no f form$/, '$1: não tem forma com f'],
  [/^(\w+\.[BW] Ws): no \.B or \.W \((.+) or (.+)\) \(xc16-as refuses it\)$/, `$1: sem .B nem .W ($2 ou $3)${RECUSA}`],
  [/^(\w+\.B Ws): no \.B \(a byte's bit in (.+) only\) \(xc16-as refuses it\)$/, `$1: sem .B (o bit de um byte só em $2)${RECUSA}`],
  [/^(\w+ Ws, Wb): BTST only$/, '$1: só BTST'],
  [/^(MOV(?:\.B)? .+): WREG only$/, '$1: só WREG'],
  [/^(MOV .+): an even f$/, '$1: um f par'],
  [/^(MOV .+): the same Wb$/, '$1: o mesmo Wb'],
  [new RegExp(`^(\\w+\\.D): (W\\d+) is not a register pair's \\(an even register, (.+)\\)${REFUSES}`), `$1: $2 não é o de um par de registos (um registo par, $3)${RECUSA}`],
  [/^(\w+\.W f): no \.W in its f form \((.+)\) \(xc16-as refuses it\)$/, `$1: sem .W na sua forma com f ($2)${RECUSA}`],
  [/^(BRA [\s\S]*): no such condition$/, '$1: condição inexistente'],
  [/^no instruction (\S*): ([\s\S]*)$/, 'a instrução $1 não existe: $2'],
  [/^no instruction (\S+)$/, 'a instrução $1 não existe'],
  [/^Invalid mnemonic: '(\S*)' \((\w+) takes (.+)\)$/, (m, head, mn, list) => `mnemónica inválida: '${head}' (${mn} aceita ${takesPt(list)})`],
  [/^rest of line ignored; first ignored character is `,'$/, "resto da linha ignorado; o primeiro carácter ignorado é `,'"],
  [/^(\S+) cannot follow a REPEAT$/, '$1 não pode seguir um REPEAT'],
  [new RegExp(`^(?:one operand|(\\d+) operands) too many, its form takes (\\d+)${REFUSES}`), (m, n, takes) => `${n ? `${n} operandos` : 'um operando'} a mais, a sua forma leva ${takes}${RECUSA}`],
  // directives
  [/^no directive (\S+)$/, 'a diretiva $1 não existe'],
  [/^an instruction outside the program's section \(\.text\): ([\s\S]*)$/, 'uma instrução fora da secção do programa (.text): $1'],
  [/^(\.org [\s\S]*): not an even address after (0x[0-9a-f]+)(?: \(an offset from the section's start, (0x[0-9a-f]+)\))?$/,
    (m, org, after, start) => `${org}: não é um endereço par depois de ${after}${start ? ` (um deslocamento a partir do início da secção, ${start})` : ''}`],
  [/^(\.section [\s\S]*): the program's \(\.text\) or the data memory's \(\.bss\) only$/, '$1: só a do programa (.text) ou a da memória de dados (.bss)'],
  [/^(\.include [\s\S]*): only the PIC24FJ1024GB610's names, ("\S+"), are built in$/, '$1: só os nomes do PIC24FJ1024GB610, $2, estão incluídos'],
  [/^(config [\s\S]*): no such configuration word \((.+)\)$/, '$1: palavra de configuração inexistente ($2)'],
  [/^(config .*?): no setting (.*?)( \([^()]+\))?$/, '$1: o valor $2 não existe$3'],
  [/^(config [\s\S]*) set again \(first at line (\d+)\)$/, '$1 definida outra vez (a primeira na linha $2)'],
  // labels, memory and the link
  [/^the label '(\S+)' is defined twice: at line (\d+) and at line (\d+)$/, "a etiqueta '$1' está definida duas vezes: na linha $2 e na linha $3"],
  [/^the data memory overflowed: \.bss reaches (0x[0-9a-f]+), past (0x[0-9a-f]+)$/, 'a memória de dados não chega: .bss vai até $1, para lá de $2'],
  [/^not enough memory for the stack after \.bss: (\d+) bytes needed, (-?\d+) available \(XC16's linker refuses it\)$/,
    'não há memória para a pilha depois de .bss: $1 bytes necessários, $2 disponíveis (o linker do XC16 recusa-o)'],
  [/^(\S+) is not \.global: XC16's linker would leave its vector to __DefaultInterrupt$/, '$1 não é .global: o linker do XC16 deixaria o seu vetor a __DefaultInterrupt'],
];

const STRINGS = new Map(Object.entries(PIC24_ASM_PT));
function own(text) {
  const s = STRINGS.get(text);
  if (s !== undefined) return s;
  for (const [re, rep] of PIC24_ASM_PT_PATTERNS) if (re.test(text)) return text.replace(re, rep);
  return null;
}

/** The Portuguese of a message of the PIC24's assembler, null when it is none: an instruction's after its source statement
 *  (`mov #2000, w0, w1: one operand too many…`), which stays as written, whatever colons it has. */
export function pic24AsmText(text) {
  const whole = own(text);
  if (whole !== null) return whole;
  for (let i = text.indexOf(': '); i > 0; i = text.indexOf(': ', i + 1)) {
    const said = own(text.slice(i + 2));
    if (said !== null) return text.slice(0, i + 2) + said;
  }
  return null;
}
