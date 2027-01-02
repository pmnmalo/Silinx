// The PIC24's assembler's messages in Portuguese (#10421, web/js/i18n-pic24-asm.js): every text asm.js and asm-expr.js give an
// error or a warning, read from the code (its ternaries' branches apart, its other ${…} filled); a new one with no Portuguese
// fails. Real programs' messages, exactly; where they are drawn: a mark, Check Syntax, a Build, a refused Try it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './ui/core-hooks.js';
import { expression, textsOf } from './tool-reasons.js';
import { assembleProgram } from '../packages/silinx-pic24/src/asm.js';
import { assemblePic24Node } from '../core/pic24-asm-device.js';
import { checkAsm } from '../core/asm-check.js';
import { tryRoutine } from '../core/try-routine.js';

// (the console's rule of which of a process's lines are Silinx's own, and how one is drawn: web/js/console.js's own code)
const consoleLines = (t, src = fs.readFileSync(path.join(ROOT, 'web', 'js', 'console.js'), 'utf8')) => new Function('t', `${src.slice(src.indexOf('const TAGGED = '), src.indexOf('// (the language changed: the lines drawn again')).replace('export function', 'function')}
return { appText, own: ownProcessLine };`)(t);

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true });
const { diagText, t, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;
const { pic24AsmText } = await import('../web/js/i18n-pic24-asm.js');
const { drawnMessage } = await import('../web/js/diaghelp.js');

// (an English word of a sentence; what is quoted, the operands' forms and the tools' names have none)
const ENGLISH = /\b(?:the|its|is|are|by|or|and|that|cannot|only|after|here|expected|missing|not|no such|takes|too|many|needed|available|would|refuses|first|line|label|register|instruction|name|value|form|set|again|operands?)\b/i;
// (an instruction's form alone, the same in both languages)
const FORM = /^MOV (?:f|Wd|Ws, Wd)$/;
const translated = (en) => {
  const pt = diagText(en);
  if (FORM.test(en)) { assert.equal(pt, en); return pt; }
  assert.notEqual(pt, en, `no Portuguese: ${en}`);
  assert.doesNotMatch(pt, ENGLISH, `${en}\n${pt}`);
  assert.doesNotMatch(pt, /undefined|\$[1-9]/, `${en}\n${pt}`);
  return pt;
};

const either = (...a) => a.slice(0, -1).map((x) => `x ? ${JSON.stringify(x)} : `).join('') + JSON.stringify(a.at(-1));
const SRC = path.join(ROOT, 'packages', 'silinx-pic24', 'src');
const read = (f) => fs.readFileSync(path.join(SRC, f), 'utf8').split('\n').map((l) => (/^\s*(?:\/\/|\*|\/\*)/.test(l) ? '' : l)).join('\n');
const asm = read('asm.js');
// the names of an operand, read from the code too: a literal's, a register's, a range's
const names = (re) => [...new Set([...asm.matchAll(re)].map((m) => m[1]))];
const LITS = [...names(/\blit\([^;]*?, '(\w+)'\)/g), 'lit8', 'literal'], REGS = [...names(/\breg\([^()]*, '(\w+)'\)/g), 'a register'], RANGES = [...names(/\brange\([^;]*?, '([.\w]+)'\)/g), ...LITS];
// what each ${…} may be (a mnemonic, a suffix, an address, a source's text)
const VALUES = { 'c.m': "'MOV'", mn: "'MOV'", kind: "'SS'", v: "'-7'", lo: "'-128'", hi: "'255'", 'o.n': "'3'", fn: "'handle'", up: "'RP1R'",
  'head.toLowerCase()': "'mov.q'", 'all.length > 1 ? `${all.slice(0, -1).join(\', \')} or ${all.at(-1)}` : all[0]': either('.S, .U or .SD', 'no suffix', 'no suffix, .B or .W', '.B'),
  'all.length - used': "'2'", used: "'2'" };
const NUMBERS = /^(?:at|env\.pc|env\.section0|env\.data\.end|link\.DATA_END)\.toString\(16\)|^(?:LINK\.STACK_MIN|free|i \+ 1|where\[m\[1\]\]|env\.configLine\.get\(addr\))$/;
const sample = (e) => (NUMBERS.test(e) ? '12' : /^Object\.keys/.test(e) ? 'x1, x2' : /^c\.sfx\.find/.test(e) ? 'C' : 'x1');

/** The messages of a source: [text]. `message` passed on (error(line, message), e.message) is checked where it is made. */
function messages(code) {
  const out = [];
  for (const m of code.matchAll(/\bfail\(|\benv\.warn\(|\bmessage: |\berror\((?:i \+ 1|src\.length), /g)) {
    const e = expression(code, m.index + m[0].length);
    if (['msg', 'e.message', ''].includes(e)) continue;
    const of = e.startsWith('`#${what}') ? LITS : e === '`${what} expected`' ? REGS : e.startsWith('`${what} ') ? RANGES : null;
    const consts = new Map(Object.entries(of ? { ...VALUES, what: either(...of) } : VALUES));
    out.push(...textsOf(e, sample, consts));
  }
  return out;
}

test('every message of the assembler has its Portuguese, alone and after the source statement it is of', () => {
  const all = [...messages(asm), ...messages(read('asm-expr.js'))];
  assert.ok(all.length > 100, `${all.length} messages`);
  assert.ok(LITS.includes('lit10') && REGS.includes('Wnd') && RANGES.includes('branch') && RANGES.includes('.word'));
  for (const en of all) {
    const pt = translated(en);
    assert.equal(diagText(`mov #':', [w0: w1]: ${en}`), `mov #':', [w0: w1]: ${pt}`);
  }
});

test('a text of no message of the assembler stays as it is', () => {
  for (const s of ['a counter: it overflowed', 'pic/x.s:3: Error: bad expression', 'mov w0: something else', ': no value here', 'unknown name: zz']) {
    assert.equal(pic24AsmText(s), null, s);
    assert.equal(diagText(s), s);
  }
});

const PROGRAM = `        .include "other.inc"
__reset:
        mov #2000, w0, w1
        mov.b #300, w0
        mov #lost, w1
        frob w1
        add w1
        mov #(1, w0
        .zz 3
        repeat #3
        bra __reset
        config __FWDT, NOPE
__reset:
        mov w1, 0x801
        div.q w0, w1
        nop , w1
        cp w0
        goto [w1]
        bra w0, __reset
__T1Interrupt: retfie
`;
const WARNED = `        .include "p24FJ1024GB610.inc"
        .global __reset
        config __FWDT, FWDTEN_ON
        config __FWDT, FWDTEN_OFF
__reset:
        mov w0, DSRPAG
        bra __reset
__T1Interrupt: retfie
__DefaultInterrupt: retfie
`;
test('a program\'s errors and warnings, exactly', () => {
  const said = (list) => list.map((e) => `${e.line}: ${diagText(e.message)}`), bad = assembleProgram(PROGRAM, { file: 'pic/bad.s' });
  assert.deepEqual(said(bad.errors), [
    "13: a etiqueta '__reset' está definida duas vezes: na linha 2 e na linha 13",
    '1: .include "other.inc": só os nomes do PIC24FJ1024GB610, "p24FJ1024GB610.inc", estão incluídos',
    '3: mov #2000, w0, w1: um operando a mais, a sua forma leva 2 (o xc16-as recusa-o)',
    '4: mov.b #300, w0: lit8 300 fora de -128..255',
    '5: mov #lost, w1: símbolo desconhecido: lost',
    '6: a instrução FROB não existe:         frob w1',
    '7: add w1: ADD: 1 a 3 operandos',
    "8: mov #(1, w0: falta um ')': (1",
    '9: a diretiva .zz não existe',
    '11: bra não pode seguir um REPEAT',
    '12: config __FWDT: o valor NOPE não existe (FWDTEN_OFF, FWDTEN_ON)',
    '14: mov w1, 0x801: MOV Wns, f: um f par',
    "15: div.q w0, w1: mnemónica inválida: 'div.q' (DIV aceita .S, .U, .SW, .SD, .UW ou .UD)",
    "16: nop , w1: resto da linha ignorado; o primeiro carácter ignorado é `,'",
    '17: cp w0: falta um operando',
    '18: goto [w1]: esperava-se uma etiqueta ou um endereço',
    '19: bra w0, __reset: esperava-se uma condição (C, Z, GT…)',
  ]);
  const ok = assembleProgram(WARNED, { file: 'pic/ok.s' });
  assert.deepEqual(ok.errors, []);
  assert.deepEqual(said(ok.warnings), [
    '4: config __FWDT definida outra vez (a primeira na linha 3)',
    "6: 'DSRPAG' é 0 aqui, como o xc16-as o lê: o p24FJ1024GB610.inc do XC16 faz dele a posição do campo de bits DSRPAG do registo, não o registo em 0x0032 (_DSRPAG)",
    '8: __T1Interrupt não é .global: o linker do XC16 deixaria o seu vetor a __DefaultInterrupt',
    '9: __DefaultInterrupt não é .global: o linker do XC16 usaria a sua',
  ]);
});

test('where they are drawn: a mark, Check Syntax, a Build\'s line, a refused Try it; the message itself stays English', async () => {
  const src = '        .global __reset\n__reset:\n        frob w1\n';
  const [d] = checkAsm(src, 'pic/bad.s', 'pic24');
  assert.equal(d.message, 'no instruction FROB:         frob w1');
  assert.equal(drawnMessage(d), 'a instrução FROB não existe:         frob w1');
  assert.equal(drawnMessage({ ...d, tool: 'SilinxAsm' }), 'a instrução FROB não existe:         frob w1');
  assert.equal(drawnMessage({ ...d, tool: 'XST' }), d.message);   // (another tool's: as it wrote it)
  const { appText, own } = consoleLines(t), node = { id: 'pic', board: 'explorer-1632' };
  const bad = assemblePic24Node(node, { main: 'pic/bad.s', hex: 'pic.hex' }, src).lines;
  assert.equal(bad[1], 'ERROR: pic/bad.s:3: no instruction FROB:         frob w1');
  assert.ok(own(bad[1]));
  assert.equal(appText(bad[1]), 'ERROR: pic/bad.s:3: a instrução FROB não existe:         frob w1');
  const good = assemblePic24Node(node, { main: 'pic/ok.s', hex: 'pic.hex' }, '        .global __reset\n__reset:\n        bra __reset\n').lines.find((l) => l.startsWith('WARNING'));
  assert.ok(own(good));
  assert.equal(appText(good), 'WARNING: pic/ok.s: o watchdog está ligado (a sua palavra de configuração apagada): reinicia um programa que não o limpa (config __FWDT, FWDTEN_OFF desliga-o)');
  // (XC16's own assembler on the same kind of file: as it wrote it)
  assert.equal(appText('ERROR: pic/bad.s:3: Error: junk at end of line'), 'ERROR: pic/bad.s:3: Error: junk at end of line');
  const r = await tryRoutine({ board: 'explorer-1632', source: src, file: 'pic/bad.s', label: '__reset', regs: {} });
  assert.equal(r.error, 'pic/bad.s does not assemble: 1 error(s), the first: line 3: no instruction FROB:         frob w1');
  assert.equal(t(`Try it: ${r.error}`), 'Experimentar: pic/bad.s não foi assemblado: 1 erro(s), o primeiro: linha 3: a instrução FROB não existe:         frob w1');
});
