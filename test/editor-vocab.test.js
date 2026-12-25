// The text editor's vocabulary (#6488, core/editor-vocab.js): each language's and device's words, each once; their
// addresses and numbers against the data sheets' (the ATmega328P's DDRB, PORTB, ADCSRA; the PIC24FJ1024GB610's TRISA,
// T1CON); every register a word of the assembler (the reference: each assembles); C's per processor; none for a language
// without one; wordInfo's lookup (an assembly's in any case); the registers first at an operand that takes one's address
// (#6572), against what each assembler takes there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstWords, vocabularyOf, wordInfo } from '../core/editor-vocab.js';
import { avrAssemble } from '../core/avr-asm.js';
import { assembleProgram } from '../packages/silinx-pic24/src/asm.js';

const byType = (list) => list.reduce((o, w) => ({ ...o, [w.type]: (o[w.type] ?? 0) + 1 }), {});

test('each vocabulary: its kinds of words, each label once; none for Python, JSON, text', () => {
  for (const [s, c] of [['asm-avr', null], ['asm-avr-gnu', null], ['asm-pic24', null], ['c', null], ['c', 'avr'], ['c', 'pic24'], ['cpp', 'ps'], ['arduino', 'avr']]) {
    const v = vocabularyOf(s, c);
    assert.equal(new Set(v.map((w) => w.label)).size, v.length, `${s} ${c}`);
    for (const w of v) assert.deepEqual(Object.keys(w).sort(), ['detail', 'label', 'type'], w.label);
  }
  const avr = byType(vocabularyOf('asm-avr'));
  assert.ok(avr.instruction >= 100 && avr.directive === 16 && avr.register >= 32 + 80 && avr.bit >= 200 && avr.vector >= 20, JSON.stringify(avr));
  const pic = byType(vocabularyOf('asm-pic24'));
  assert.ok(pic.instruction >= 70 && pic.directive === 15 && pic.register >= 16 + 100 && pic.bit > 50 && pic.vector > 20, JSON.stringify(pic));
  assert.deepEqual(byType(vocabularyOf('c')), { keyword: 37, type: 9 });
  assert.deepEqual(byType(vocabularyOf('cpp', 'ps')), { keyword: 52, type: 9 });
  assert.ok(byType(vocabularyOf('c', 'avr')).register > 80);
  assert.ok(byType(vocabularyOf('c', 'pic24')).vector > 20);
  assert.deepEqual(vocabularyOf('arduino', null), vocabularyOf('arduino', 'avr'));
  for (const s of ['python', 'json', 'text', 'vhdl']) assert.deepEqual(vocabularyOf(s), [], s);
});

test('the addresses and numbers: the data sheets\'; wordInfo (an assembly\'s in any case, C\'s exact)', () => {
  assert.deepEqual(wordInfo('DDRB', 'asm-avr'), { label: 'DDRB', type: 'register', detail: 'I/O 0x04 · data 0x24' });
  assert.equal(wordInfo('PORTB', 'c', 'avr').detail, 'I/O 0x05 · data 0x25');
  assert.equal(wordInfo('ADCSRA', 'asm-avr').detail, 'data 0x7a');
  assert.equal(wordInfo('DDB5', 'asm-avr').detail, 'bit 5');
  assert.equal(wordInfo('INT0addr', 'asm-avr').detail, 'vector 0x02');
  assert.equal(wordInfo('LDI', 'asm-avr').label, 'ldi');
  assert.equal(wordInfo('TRISA', 'asm-pic24').detail, 'SFR 0x0662');
  assert.equal(wordInfo('T1CON', 'asm-pic24').detail, 'SFR 0x0194');
  assert.equal(wordInfo('TON', 'asm-pic24').detail, 'bit 15');
  assert.equal(wordInfo('MOV', 'asm-pic24').label, 'mov');
  // (the linker's names of the stack, #10685)
  assert.deepEqual(['__SP_init', '__SPLIM_init'].map((w) => wordInfo(w, 'asm-pic24')), [{ label: '__SP_init', type: 'constant', detail: 'linker: W15, after .bss' }, { label: '__SPLIM_init', type: 'constant', detail: 'linker: SPLIM 0x7ff0' }]);
  assert.deepEqual(wordInfo('LATAbits', 'c', 'pic24'), { label: 'LATAbits', type: 'register', detail: 'SFR 0x0666' });
  assert.equal(wordInfo('_T1Interrupt', 'c', 'pic24').type, 'vector');
  assert.equal(wordInfo('volatile', 'c').type, 'keyword');
  assert.equal(wordInfo('ddrb', 'c', 'avr'), null);   // (C's case matters)
  assert.equal(wordInfo('DDRB', 'c'), null);   // (no processor: no register)
  assert.equal(wordInfo('nothing', 'asm-avr'), null);
});

test('every register and bit of an assembly\'s vocabulary is a name its assembler takes (each assembled)', () => {
  const avr = vocabularyOf('asm-avr').filter((w) => (w.type === 'register' && !/^r\d+$/.test(w.label)) || w.type === 'bit' || w.type === 'vector');
  const src = avr.map((w) => `.equ X_${w.label} = ${w.label}`).join('\n');
  assert.deepEqual(avrAssemble(src, { file: 'v.asm' }).errors, []);
  const pic = vocabularyOf('asm-pic24').filter((w) => (w.type === 'register' && !/^W\d+$/.test(w.label)) || w.type === 'constant');
  const r = assembleProgram(`    .global __reset\n__reset:\n${pic.map((w) => `    .equ X_${w.label}, ${w.label}`).join('\n')}\n    bra __reset\n`, { file: 'v.s' });
  assert.deepEqual(r.errors, []);
});

const firsts = (syntax, before) => { const f = firstWords(syntax, before); return f && vocabularyOf(syntax).filter(f).map((w) => w.label); };

test('#6572 an AVR\'s operand that is a register\'s address: exactly the registers its assembler takes there', () => {
  const regs = vocabularyOf('asm-avr').filter((w) => w.type === 'register' && !/^r\d+$/.test(w.label)).map((w) => w.label);
  const line = { in: ['  in r16, ', ''], out: ['  out ', ', r16'], sbi: ['  sbi ', ', 3'], cbi: ['  cbi ', ', 3'], sbic: ['  sbic ', ', 3'], sbis: ['  sbis ', ', 3'], lds: ['  lds r16, ', ''], sts: ['  sts ', ', r16'] };
  for (const [name, [before, after]] of Object.entries(line)) {
    const takes = regs.filter((r) => !avrAssemble(`${before}${r}${after}\n  nop\n`, { file: 'v.asm' }).errors.length);
    assert.ok(takes.includes('DDRB'), name);
    assert.deepEqual(firsts('asm-avr', before), takes, name);
    assert.deepEqual(firsts('asm-avr-gnu', before.toUpperCase()), takes, name);
  }
  assert.ok(!firsts('asm-avr', '  out ').includes('ADCSRA') && firsts('asm-avr', '  sts ').includes('ADCSRA'));
  // (after a label; inside avr-libc's macro)
  assert.deepEqual(firsts('asm-avr', 'loop: out '), firsts('asm-avr', '  out '));
  assert.deepEqual(firsts('asm-avr-gnu', '  out _SFR_IO_ADDR('), firsts('asm-avr', '  out '));
  // (the other operand, a bit's or a register's; another instruction; the mnemonic itself; no line)
  for (const b of ['  sbi DDRB, ', '  in ', '  out DDRB, ', '  lds ', '  sts DDRB, ', '  ldi r16, ', '  rjmp ', '  ', '', 'loop: ', '.equ X = ']) assert.equal(firstWords('asm-avr', b), null, b);
});

test('#6572 a PIC24\'s SFR operand: the instructions whose assembler takes one; not after # or [', () => {
  const ok = (l) => !assembleProgram(`    .global __reset\n__reset:\n    ${l}\n    bra __reset\n`, { file: 'v.s' }).errors.length;
  // (a branch, a call, a loop count or an address takes any number: no register's place)
  const FLOW = /^(bra|call|rcall|goto|do|repeat|disi|lnk)$/;
  const names = vocabularyOf('asm-pic24').filter((w) => w.type === 'instruction').map((w) => w.label);
  const sfr = names.filter((n) => !FLOW.test(n) && ['', ', #1', ', WREG', ', W1'].some((x) => ok(`${n} TRISA${x}`)));
  assert.ok(['mov', 'bset', 'btss', 'clr', 'push', 'mul'].every((n) => sfr.includes(n)), sfr.join());
  assert.deepEqual(names.filter((n) => firstWords('asm-pic24', `    ${n} `)), sfr);
  const first = firsts('asm-pic24', '    bset ');
  assert.ok(first.includes('TRISA') && first.includes('T1CON') && !first.includes('W0') && !first.includes('TON'));
  for (const b of ['    mov W0, ', '    BSET.B ', '__reset: clr ']) assert.deepEqual(firsts('asm-pic24', b), first, b);
  assert.ok(ok('mov W0, TRISA'));
  for (const b of ['    bset TRISA, ', '    bset TRISA, #', '    mov #', '    mov [', '    add W0, ', '    bra ', '    ']) assert.equal(firstWords('asm-pic24', b), null, b);
  // (a language with no register's address here)
  for (const s of ['asm-msp430', 'asm-arm', 'c', 'text']) assert.equal(firstWords(s, '  out '), null, s);
});
