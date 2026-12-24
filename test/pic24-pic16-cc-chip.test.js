// The PIC16 C compiler and the chip (#10325, packages/silinx-pic24/src/pic16/cc): its instructions' words against the data
// sheet's table, the registers, their bits and fields, one access for one in C, the delays to the cycle, the
// configuration word, main's end, the start's first values, the PIC16F628A. The programs run on the emulator.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, CHIPS } from '../packages/silinx-pic24/src/pic16/cc/index.js';
import { assemble } from '../packages/silinx-pic24/src/pic16/cc/asm.js';
import { counters } from '../packages/silinx-pic24/src/pic16/cc/delay.js';
import { chipNames } from '../packages/silinx-pic24/src/pic16/cc/names.js';
import { device } from '../packages/silinx-pic24/src/pic16/index.js';
import { op } from './pic24-pic16-lib.mjs';
import { built, errorsOf, nodeOf, ran, said } from './pic24-pic16-cc-lib.mjs';
import { program } from './pic24-pic16-cc-gen.mjs';

const XC = '#include <xc.h>\n';
const body = (text, before = '') => `${XC}${before}void main(void) {\n${text}\nfor (;;);\n}\n`;
// a function's instructions, as the listing writes them
const lines = (r, fn = 'main') => r.code.filter((i) => i.fn === fn).map((i) => i.text);

test('#10325 each instruction\'s word is the data sheet\'s: every one of many programs, encoded again from its text by table 15-2', () => {
  const seen = new Set(), regs = device.PIC16F877A.names;
  for (let seed = 1; seed <= 25; seed++) {
    const p = program(seed, { wide: seed % 2 === 0, long: seed % 3 === 0 });
    const r = built(`${XC}${p.source}void main(void) { main1(); CLRWDT(); NOP(); SLEEP(); _delay(7); PORTBbits.RB1 = 1; ADCON0bits.CHS = 5; PORTC -= 1; }`, { quiet: true });
    for (const i of r.code) {
      const [name, rest = ''] = i.text.split(/ (.*)/), args = rest ? rest.split(', ') : [];
      seen.add(name);
      if (name === 'GOTO' || name === 'CALL') { assert.equal(i.word, op(name, Number(args[0]) & 0x7ff), i.text); continue; }
      if (/LW$/.test(name)) { assert.equal(i.word, op(name, Number(args[0])), i.text); continue; }
      if (!args.length) { assert.equal(i.word, op(name), name); continue; }
      // (a variable's address is in its word alone: the registers' are checked)
      const f = regs[args[0]] !== undefined ? regs[args[0]] & 0x7f : /^7\dh$/.test(args[0]) ? parseInt(args[0], 16) : i.word & 0x7f;
      const more = args.slice(1).map((x) => (x === 'F' ? 1 : x === 'W' ? 0 : Number(x)));
      assert.equal(i.word, op(name, f, ...more), i.text);
    }
  }
  assert.deepEqual([...seen].sort(), ['ADDLW', 'ADDWF', 'ANDLW', 'ANDWF', 'BCF', 'BSF', 'BTFSC', 'BTFSS', 'CALL', 'CLRF', 'CLRWDT', 'COMF', 'DECF', 'DECFSZ', 'GOTO', 'INCF', 'IORLW', 'IORWF',
    'MOVF', 'MOVLW', 'MOVWF', 'NOP', 'RETFIE', 'RETURN', 'RLF', 'RRF', 'SLEEP', 'SUBLW', 'SUBWF', 'SWAPF', 'XORLW', 'XORWF']);
});

test('#10325 the 35 instructions, each with a word written by hand from the data sheet\'s table 15-2 (DS39582B), not by this repository\'s emulator', () => {
  // (the byte 25h or, with a bank to choose, the register A5h: 7 bits, 010 0101; a bit 5: 101; a literal C3h: 1100 0011)
  const f = { sfr: 0x25 }, k = 0xc3, WRITTEN = [
    [{ op: 'ADDWF', f, d: 'F' }, '00 0111 1010 0101'], [{ op: 'ADDWF', f, d: 'W' }, '00 0111 0010 0101'], [{ op: 'ANDWF', f, d: 'F' }, '00 0101 1010 0101'], [{ op: 'CLRF', f }, '00 0001 1010 0101'],
    [{ op: 'CLRW' }, '00 0001 0000 0000'], [{ op: 'COMF', f, d: 'F' }, '00 1001 1010 0101'], [{ op: 'DECF', f, d: 'W' }, '00 0011 0010 0101'], [{ op: 'DECFSZ', f, d: 'F' }, '00 1011 1010 0101'], [{ op: 'NOP' }, '00 0000 0000 0000'],
    [{ op: 'INCF', f, d: 'F' }, '00 1010 1010 0101'], [{ op: 'INCFSZ', f, d: 'W' }, '00 1111 0010 0101'], [{ op: 'IORWF', f, d: 'W' }, '00 0100 0010 0101'], [{ op: 'MOVF', f, d: 'W' }, '00 1000 0010 0101'],
    [{ op: 'MOVWF', f }, '00 0000 1010 0101'], [{ op: 'RLF', f, d: 'F' }, '00 1101 1010 0101'], [{ op: 'RRF', f, d: 'F' }, '00 1100 1010 0101'], [{ op: 'SUBWF', f, d: 'W' }, '00 0010 0010 0101'],
    [{ op: 'SWAPF', f, d: 'F' }, '00 1110 1010 0101'], [{ op: 'XORWF', f, d: 'F' }, '00 0110 1010 0101'],
    [{ op: 'BCF', f, b: 5 }, '01 0010 1010 0101'], [{ op: 'BSF', f, b: 5 }, '01 0110 1010 0101'], [{ op: 'BTFSC', f, b: 5 }, '01 1010 1010 0101'], [{ op: 'NOP' }, '00 0000 0000 0000'], [{ op: 'BTFSS', f, b: 5 }, '01 1110 1010 0101'], [{ op: 'NOP' }, '00 0000 0000 0000'],
    [{ op: 'ADDLW', k }, '11 1110 1100 0011'], [{ op: 'ANDLW', k }, '11 1001 1100 0011'], [{ op: 'CLRWDT' }, '00 0000 0110 0100'], [{ op: 'IORLW', k }, '11 1000 1100 0011'], [{ op: 'MOVLW', k }, '11 0000 1100 0011'],
    [{ op: 'SLEEP' }, '00 0000 0110 0011'], [{ op: 'SUBLW', k }, '11 1100 1100 0011'], [{ op: 'XORLW', k }, '11 1010 1100 0011'],
    [{ op: 'RETFIE' }, '00 0000 0000 1001'], [{ op: 'RETLW', k }, '11 0100 1100 0011'], [{ op: 'RETURN' }, '00 0000 0000 1000'],
  ];
  const main = { name: 'main' }, { code } = assemble(device.PIC16F877A, [{ name: 'main', fn: main, code: [...WRITTEN.map(([i]) => i), { call: main, op: 'CALL' }, { label: 'x' }, { op: 'GOTO', l: 'x' }] }], []);
  const mine = code.filter((i) => i.fn === 'main'), word = (bits) => parseInt(bits.replace(/ /g, ''), 2);
  WRITTEN.forEach(([i, bits], n) => assert.equal(mine[n].word.toString(2), word(bits).toString(2), `${mine[n].text} (${i.op})`));
  // (CALL 10 0kkk kkkk kkkk and GOTO 10 1kkk kkkk kkkk: main is at 6, its last instruction at 6 + 36 + 1)
  assert.deepEqual([mine[0].addr, ...mine.slice(-2).map((i) => i.word)], [6, word('10 0000 0000 0110'), word('10 1000 0010 1011')]);
  assert.equal(new Set([...WRITTEN.map(([i]) => i.op), 'CALL', 'GOTO']).size, 35);
});

test('#10325 a bit is one BSF or BCF, a port changed in place one instruction, a bit tested one BTFSS or BTFSC', () => {
  assert.deepEqual(lines(built(body('PORTBbits.RB1 = 1; RB2 = 0; PORTB |= 0x10; PORTB &= ~0x20; PORTB ^= 0x81; PORTB += 3; PORTB = 0;'))).slice(0, 9),
    ['BSF PORTB, 1', 'BCF PORTB, 2', 'BSF PORTB, 4', 'BCF PORTB, 5', 'MOVLW 0x81', 'XORWF PORTB, F', 'MOVLW 0x03', 'ADDWF PORTB, F', 'CLRF PORTB']);
  assert.deepEqual(lines(built(body('while (!PORTAbits.RA4); if (PORTB & 8) RB1 = 1;'))).slice(0, 5), ['BTFSS PORTA, 4', 'GOTO 0x0006', 'BTFSS PORTB, 3', 'GOTO 0x000B', 'BSF PORTB, 1']);
});

test('#10325 a register read once in C is read once: the reads and the writes of RCREG, PORTB and TXREG counted', () => {
  const count = (text) => {
    const r = built(body(text, 'unsigned char x, y; int z; volatile unsigned char v;')), code = lines(r);
    return (name) => code.filter((t) => new RegExp(` ${name}\\b`).test(t)).length;
  };
  assert.equal(count('x = RCREG;')('RCREG'), 1);
  assert.equal(count('RCREG;')('RCREG'), 1, 'read for nothing: read all the same');
  assert.equal(count('if (RCREG == 5 || x) y = 1;')('RCREG'), 1);
  assert.equal(count('z = RCREG << 3;')('RCREG'), 1);
  assert.equal(count('z = (signed char)RCREG;')('RCREG'), 1);
  assert.equal(count('x = PORTB++;')('PORTB'), 2, 'read, then written');
  assert.equal(count('x = (PORTB = y);')('PORTB'), 1, 'written, not read again');
  assert.equal(lines(built(body('PORTB = PORTB;')))[0], 'MOVF PORTB, F', 'one instruction reads it and writes it');
  assert.equal(count('PORTB = PORTC = 0;')('PORTC'), 1);
  assert.equal(count('v; v; v = 1; v = 1; x = v;')('v'), 5, 'a volatile variable\'s accesses all kept');
  assert.equal(count('x = v + v;')('v'), 2);
});

test('#10325 bits and fields: their values, a field\'s neighbours unchanged, a bit given a value\'s low bit, a comparison\'s, another bit', () => {
  const { get, log } = ran(body(`
    TRISB = 0; PORTB = 0xff;
    ADCON0 = 0x41; ADCON0bits.CHS = 5; a = ADCON0; b = ADCON0bits.CHS; ADCON0bits.CHS = n; c = ADCON0; CHS = n + 9; d = ADCON0;
    T1CONbits.T1CKPS = 2; e = T1CON; T1CKPS1 = 0; f = T1CON; ADCON0bits.CHS++; g = ADCON0; ADCON0bits.CHS += 6; k = ADCON0bits.CHS;
    CCP2CON = 0; CCP2CONbits.CCP2X = n; h = CCP2CON; CCP2X = (n > 2); i = CCP2CON; CCP2Y = !CCP2X; CCP2X = ~CCP2X; j = CCP2CON;
    l = (CCP2CONbits.CCP2M = 0x1f); m = CCP2CONbits.CCP2M--; o = CCP2CON; CCP2X ^= 1; CCP2X |= 1; p = CCP2CONbits.CCP2X++; q = CCP2CONbits.CCP2X;
    done = 1;`, 'unsigned char a, b, c, d, e, f, g, h, i, j, k, l, m, n = 6, o, p, q, done;\n'), { quiet: true });   // (a field given 1Fh)
  const v = Object.fromEntries([...'abcdefghijklmopq'].map((x) => [x, get(x)]));
  assert.deepEqual(v, { a: 0x69, b: 5, c: 0x71, d: 0x79, e: 0x20, f: 0, g: 0x41, h: 0, i: 0x20, j: 0x00, k: 6, l: 15, m: 15, o: 0x0e, p: 1, q: 0 });
  assert.deepEqual(log, []);
});

test('#10325 __delay_ms, __delay_us and _delay take their cycles exactly: every count to 3000, those around each counter\'s ends, the longest', () => {
  const taken = (n) => {
    const r = built(body(`_delay(${n});`)), at = (name) => r.code.find((i) => i.fn === name).addr, node = nodeOf(r), { cpu } = node.mcu;
    while (cpu.pc !== at('main')) cpu.step();
    const from = cpu.cycles, end = r.code.filter((i) => i.fn === 'main').at(-1).addr;
    while (cpu.pc !== end) cpu.step();
    return cpu.cycles - from;
  };
  const counts = [...Array(3001).keys()].filter((n) => n < 40 || n % 7 === 0 || (n > 760 && n < 790) || (n > 1530 && n < 1550));
  for (const n of [...counts, 197100, 197119, 197120, 197121, 197122, 197123, 197124, 197125, 197126, 197127, 197128, 197129, 197130, 197131, 197132, 394247, 500000, 1000003]) assert.equal(taken(n), n);
  // (the longest, by its counters: running it takes too long)
  assert.deepEqual(counters(50463237), [256, 256, 256]);
  assert.deepEqual(lines(built(`#define _XTAL_FREQ 4000000UL\n${body('__delay_ms(500);')}`)), lines(built(body('_delay(500000);'))));
  assert.deepEqual(lines(built(`#define _XTAL_FREQ 20000000\n${body('__delay_us(10);')}`)), lines(built(body('_delay(50);'))));
  assert.deepEqual(lines(built(`#define _XTAL_FREQ 3579545\n${body('__delay_us(10);')}`)), lines(built(body('_delay(9);'))), '8.95 cycles: never less than the time');
  assert.deepEqual(errorsOf(body('_delay(50463238);')), ['3: a delay of 50463238 cycles is over 50463237, the longest: repeat a shorter one']);
  assert.deepEqual(errorsOf(body('__delay_ms(5);')), ['3: _XTAL_FREQ is not defined: a delay needs the oscillator\'s frequency, #define _XTAL_FREQ 4000000']);
  assert.deepEqual(errorsOf(body('__delay_ms(x);', '#define _XTAL_FREQ 4000000\nint x;\n')), ['5: a delay\'s time is a constant, not negative: for one that changes, call a short delay in a loop']);
});

test('#10325 #pragma config: each setting\'s bits, by name and by number, in quotes, the whole word; what the chip has not, refused', () => {
  const config = (text, chip) => { const r = compile({ chip, files: { 'main.c': `${text}\nvoid main(void) {}` } }); return r.ok ? r.config : said(r.errors); };
  assert.equal(config(''), 0x3fff, 'an erased chip\'s');
  assert.equal(config('#pragma config FOSC = XT, WDTE = OFF, PWRTE = ON, BOREN = ON\n#pragma config LVP = OFF'), 0x3f71);
  assert.equal(config('#pragma config "FOSC = HS", CP = ON, CPD = ON, WRT = 0'), 0x18fe);
  assert.equal(config('#pragma config CONFIG = 0x3F3A'), 0x3f3a);
  assert.equal(config('#define XT 9\n#pragma config FOSC = 3, WDTE = 0'), 0x3ffb);
  assert.equal(config('#pragma config FOSC = INTOSCIO, WDTE = OFF, PWRTE = ON, MCLRE = OFF, LVP = OFF', 'PIC16F628A'), 0x3f50);
  assert.deepEqual(config('#pragma config MCLRE = ON'), ['1: #pragma config: the PIC16F877A has no setting MCLRE: it has FOSC, WDTE, PWRTE, BOREN, LVP, CPD, CP, WRT']);
  assert.deepEqual(config('#pragma config FOSC = INTOSCIO'), ['1: #pragma config FOSC = INTOSCIO: it takes LP, XT, HS, or a number up to 3']);
  assert.deepEqual(config('#pragma config WDTE = OFF\n#pragma config WDTE = ON'), ['2: #pragma config: WDTE is set twice, to two values']);
  assert.deepEqual(config('#pragma config WDTE'), ['1: #pragma config is written SETTING = VALUE, with commas between several']);
});

test('#10325 the start gives each variable its first value whatever the memory holds; main\'s end starts the program again from address 0', () => {
  const { get } = ran('unsigned char a, b = 7, done; int c = -2; static unsigned int d = 0x1234; void main(void) { static int s = 300; c = c + s; if (a) b = 1; if (b != 7) d = 0; done = 1; for (;;); }');
  assert.deepEqual([get('a'), get('b'), get('c'), get('d')], [0, 7, 298, 0x1234]);
  const r = built(`${XC}unsigned char n; void main(void) { TRISB = 0; n++; PORTBbits.RB0 ^= 1; }`), node = nodeOf(r), { outputs } = node.run(60e6);
  assert.deepEqual(lines(r).slice(-3), ['CLRF STATUS', 'CLRF PCLATH', 'GOTO 0x0000']);
  assert.ok(outputs.filter((o) => o.pin === 'RB0').length > 3, 'again and again');
  assert.deepEqual(node.messages(), []);
});

test('#10325 the chips\' names: the PIC16F628A\'s registers are its own, a program too big for a chip is refused', () => {
  assert.deepEqual(CHIPS.map((c) => chipNames(device[c]).registers.CMCON?.addr), [0x9c, 0x1f, 0x1f, 0x1f, 0x9c, 0x19, 0x19, 0x19, 0x19, undefined, undefined, undefined]);
  assert.deepEqual(errorsOf(body('PORTC = 1;'), { chip: 'PIC16F628A' }), ['3: there is no PORTC here: it is not declared']);
  assert.deepEqual(errorsOf(body('PORTBbits.RB9 = 1;')), ['3: PORTB has no bit RB9: it has RB7, RB6, RB5, RB4, RB3, RB2, RB1, RB0']);
  assert.deepEqual(errorsOf(body('SSPSTATbits.D_A = 1;')), ['3: SSPSTAT has no bit D_A: it has SMP, CKE, P, S, UA, BF']);
  const { get, log } = ran(body('CMCON = 7; TRISB = 0; PORTB = 0x20; x = PORTB; TRISAbits.TRISA0 = 0; RA0 = 1; y = RA0; done = 1;', 'unsigned char x, y, done;\n'), { chip: 'PIC16F628A' });
  assert.deepEqual([get('x'), get('y'), log], [0x20, 1, []]);
  // (every register's bits are 8, in a register the chip has)
  for (const c of CHIPS) { const { bits, registers } = chipNames(device[c]); for (const [r, of] of Object.entries(bits)) { assert.ok(registers[r], `${c} ${r}`); for (const b of Object.values(of)) assert.ok(b.pos + b.width <= 8); } }
  const big = `${XC}${Array.from({ length: 12 }, (_, i) => `void f${i}(void) { ${'_delay(100); '.repeat(80)} }\n`).join('')}void main(void) { ${Array.from({ length: 12 }, (_, i) => `f${i}();`).join(' ')} }`;
  assert.equal(built(big).ok, true);
  assert.deepEqual(errorsOf(big, { chip: 'PIC16F627A' }), ['10: the program memory is full: f8 has no room in the PIC16F627A\'s 1024 words']);
  const many = `${Array.from({ length: 190 }, (_, i) => `int v${i} = 1;`).join('\n')}\nvoid main(void) { ${Array.from({ length: 190 }, (_, i) => `v${i}++;`).join('')} }`;
  assert.deepEqual(errorsOf(many), ['183: the data memory is full: v182 has no room in the PIC16F877A\'s 364 bytes']);
});

test('#10325 what is the compiler\'s own is read and not written: STATUS, PCLATH, PCL, FSR; INDF neither', () => {
  for (const [text, name] of [['STATUS = 0;', 'STATUS'], ['STATUSbits.RP0 = 1;', 'STATUS'], ['PCLATH |= 8;', 'PCLATH'], ['PCL = 0;', 'PCL'], ['FSR++;', 'FSR']]) {
    assert.deepEqual(errorsOf(body(text)), [`3: ${name} is the compiler's: a program in C reads it and does not write it`]);
  }
  assert.deepEqual(errorsOf(body('INDF = 1;')), ['3: INDF is the compiler\'s: a pointer does what it does']);
  built(body('if (STATUSbits.nTO) CLRWDT();'));
});
