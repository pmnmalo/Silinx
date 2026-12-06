// The MSP430 emulator's devices (#6648): their memory maps (SLAS735J table 8, SLASE59F table 6-23), the G2553's flash
// that the CPU writes only through its controller (locked at the reset: test/msp430-flash.test.js, #7362), the FR2433's FRAM that SYSCFG0 protects and its vacant memory read as 0x3FFF, the resets
// (a power-on's, a PUC's: WDTCTL's and FRCTL0's wrong passwords, the PC out of range), the G2553 in LPM4 with its reset
// vector erased; each said in the CPU's log, exactly. The loaders: Intel HEX and TI-TXT, their errors.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { G2553, FR2433, DEVICES, ORG, WDTCTL, cpuWith } from './msp430-lib.mjs';
import { Msp430, parseHex, parseTiTxt, parseImage, writeTiTxt, assemble, MSP430G2553, MSP430FR2433, deviceByName } from '../packages/silinx-msp430/src/index.js';

test('#6648 the devices: their CPUs, memory maps and vectors as their data sheets give them', () => {
  assert.deepEqual([MSP430G2553.cpu, MSP430FR2433.cpu], ['MSP430', 'MSP430X']);
  assert.deepEqual(MSP430G2553.regions.filter((r) => r.kind === 'ram' || r.kind === 'main' || r.kind === 'info').map((r) => [r.kind, r.start, r.end]),
    [['ram', 0x0200, 0x03ff], ['info', 0x1000, 0x10ff], ['main', 0xc000, 0xffff]]);
  assert.deepEqual(MSP430FR2433.regions.filter((r) => r.kind === 'ram' || r.kind === 'main' || r.kind === 'info').map((r) => [r.kind, r.start, r.end]),
    [['info', 0x1800, 0x19ff], ['ram', 0x2000, 0x2fff], ['main', 0xc400, 0xffff]]);
  assert.equal(MSP430G2553.interrupts[0xfff2], 'Timer0_A3 CCR0');
  assert.equal(MSP430FR2433.interrupts[0xffda], 'port P2');
  assert.equal(deviceByName('msp430fr2433'), MSP430FR2433);
  assert.throws(() => deviceByName('MSP430F5529'), /^Error: no MSP430 device MSP430F5529: MSP430G2553, MSP430FR2433$/);
});

for (const device of DEVICES) {
  test(`#6648 ${device}: WDTCTL reads 0x69 in its high byte; written with 0x5A it holds; another password (or a byte) is a PUC`, () => {
    const { cpu, symbols } = cpuWith(device, `
      mov #0x5A80, &${WDTCTL[device]}
      mov &${WDTCTL[device]}, R5
      mov #0x1234, R6
      mov #0x4280, &${WDTCTL[device]}
      mov #1, R7
      jmp $`);
    cpu.step(); cpu.step(); cpu.step();
    assert.equal(cpu.r[5], 0x6980);
    cpu.step();
    assert.equal(cpu.pc, symbols.get('__start'));
    assert.equal(cpu.r[6], 0x1234, 'a PUC keeps the registers but PC and SR');
    assert.equal(cpu.bus.read16(WDTCTL[device]), device === FR2433 ? 0x6904 : 0x6900, 'WDTCTL to its reset value');
    assert.deepEqual(cpu.log, [`reset: WDTCTL written with a wrong password (0x4280)`]);
    const { cpu: c2 } = cpuWith(device, `\tmov.b #0x80, &${WDTCTL[device]}\n\tjmp $`);
    c2.step();
    assert.deepEqual(c2.log, ['reset: WDTCTL written with a wrong password (0x0080)']);
  });

  test(`#6648 ${device}: the PC out of range (in the registers or vacant memory) is a PUC; a power-on reset clears the RAM`, () => {
    const { cpu, symbols } = cpuWith(device, '\tbr #0x0100\n\tjmp $');
    cpu.step();
    cpu.step();
    assert.equal(cpu.pc, symbols.get('__start'));
    assert.deepEqual(cpu.log, [`reset: the PC out of range, 0x${device === FR2433 ? '00100' : '0100'}`]);
    cpu.bus.write16(device === FR2433 ? 0x2000 : 0x0200, 0x1234);
    cpu.reset();
    assert.equal(cpu.bus.read16(device === FR2433 ? 0x2000 : 0x0200), 0);
  });
}

test('#6648 the G2553\'s flash: the CPU\'s write while its controller locks it is lost (an access violation, #7362), said once; its information memory too; an erased reset vector: LPM4', () => {
  const { cpu } = cpuWith(G2553, '\tmov #0x1234, &0xE000\n\tmov #0x5678, &0xE002\n\tmov #1, &0x1000\n\tjmp $');
  cpu.step(); cpu.step(); cpu.step();
  assert.deepEqual([cpu.bus.read16(0xe000), cpu.bus.read16(0xe002), cpu.bus.read16(0x1000)], [0xffff, 0xffff, 0xffff]);
  assert.deepEqual(cpu.log, ['a flash access violation (ACCVIFG): a write to the flash at 0xE000 while it is locked (FCTL3\'s LOCK): lost']);
  assert.equal(cpu.bus.read16(0x012c), 0x965c, 'FCTL3: LOCKA, LOCK, WAIT, ACCVIFG');
  const blank = new Msp430('MSP430G2553');
  assert.deepEqual([blank.pc, blank.sr, blank.sleeping, blank.step()], [0xfffe, 0xf0, true, 0]);
  assert.deepEqual(blank.log, []);
});

test('#6648 the FR2433\'s FRAM: protected at the reset (SYSCFG0 0x9603); written once SYSCFG0 is opened with its password; its vacant memory reads 0x3FFF', () => {
  const { cpu } = cpuWith(FR2433, `
      mov #0x1234, &0xE000
      mov &0x0160, R5
      mov #0x0000, &0x0160
      mov #0xA500, &0x0160
      mov #0x1234, &0xE000
      mov #0x5555, &0x1800
      mov #0xA502, &0x0160
      mov #0x6666, &0x1800
      mov #0x7777, &0xE002
      mov &0x4000, R6
      jmp $`);
  for (let i = 0; i < 10; i++) cpu.step();
  assert.equal(cpu.r[5], 0x9603);
  assert.deepEqual([cpu.bus.read16(0xe000), cpu.bus.read16(0x1800), cpu.bus.read16(0xe002)], [0x1234, 0x5555, 0x7777]);
  assert.equal(cpu.r[6], 0x3fff);
  assert.deepEqual(cpu.log, [
    'a write to the program FRAM at 0xE000 while SYSCFG0\'s PFWP protects it, lost',
    'SYSCFG0 written with no password (0x0000), lost',
    'a write to the information FRAM at 0x1800 while SYSCFG0\'s DFWP protects it, lost',
  ]);
});

test('#6648 the FR2433\'s FRCTL0: 0x96 read, 0xA5 opens it (NWAITS written), a wrong word a PUC, a wrong byte closes it', () => {
  const { cpu } = cpuWith(FR2433, `
      mov #0xA510, &0x01A0
      mov &0x01A0, R5
      mov.b #0x00, &0x01A1
      mov.b #0x20, &0x01A0
      mov &0x01A0, R6
      mov #0x9620, &0x01A0
      jmp $`);
  for (let i = 0; i < 6; i++) cpu.step();
  assert.deepEqual([cpu.r[5], cpu.r[6]], [0x9610, 0x9610]);
  assert.equal(cpu.bus.read16(0x01a0), 0x9600);
  assert.deepEqual(cpu.log, ['reset: FRCTL0 written with a wrong password (0x9620)']);
});

// an Intel HEX record, its checksum the two's complement of its bytes' sum
const rec = (type, addr, data) => {
  const b = [data.length, addr >> 8, addr & 0xff, type, ...data];
  return `:${[...b, (0x100 - (b.reduce((x, y) => x + y, 0) & 0xff)) & 0xff].map((v) => v.toString(16).toUpperCase().padStart(2, '0')).join('')}`;
};

test('#6648 Intel HEX: data, extended addresses, the end; its errors by line', () => {
  const eof = rec(1, 0, []);
  assert.equal(eof, ':00000001FF');
  const text = [rec(0, 0xc000, [0x00, 0xc4, 0x02, 0x43]), rec(4, 0, [0, 1]), rec(0, 0, [0x55]), eof].join('\n');
  assert.deepEqual([...parseHex(text)], [[0xc000, 0x00], [0xc001, 0xc4], [0xc002, 0x02], [0xc003, 0x43], [0x10000, 0x55]]);
  const bad = rec(0, 0xc000, [1, 2]).slice(0, -1) + '0';
  assert.throws(() => parseHex(`${bad}\n${eof}\n`), /^Error: line 1: a wrong checksum$/);
  assert.throws(() => parseHex(`${rec(0, 0xc000, [1])}\n`), /^Error: no end of file record$/);
  assert.throws(() => parseHex('hello\n'), /^Error: line 1: not an Intel HEX record$/);
  assert.throws(() => parseHex(`${eof}\n${eof}\n`), /^Error: line 2: a record after the end of file$/);
});

test('#6648 TI-TXT: @ addresses, bytes, q; written back the same; its errors; parseImage tells them apart', () => {
  const text = '@C000\n31 40 00 04 B2 40 80 5A\n20 01\n@FFFE\n00 C0\nq\n';
  const bytes = parseTiTxt(text);
  assert.equal(bytes.size, 12);
  assert.deepEqual([bytes.get(0xc000), bytes.get(0xc009), bytes.get(0xffff)], [0x31, 0x01, 0xc0]);
  assert.equal(writeTiTxt(bytes), '@C000\n31 40 00 04 B2 40 80 5A 20 01\n@FFFE\n00 C0\nq\n');
  assert.deepEqual(parseImage(text), bytes);
  assert.deepEqual(parseImage(':00000001FF\n'), new Map());
  assert.throws(() => parseTiTxt('31 40\nq\n'), /^Error: line 1: bytes before an address$/);
  assert.throws(() => parseTiTxt('@C000\n3G\nq\n'), /^Error: line 2: not a byte, 3G$/);
  assert.throws(() => parseTiTxt('@C000\n31\n'), /^Error: no q at the end$/);
  // the program runs: SP, WDTCTL held
  const cpu = new Msp430('MSP430G2553');
  cpu.load(bytes);
  cpu.step(); cpu.step();
  assert.deepEqual([cpu.r[1], cpu.bus.read16(0x0120), cpu.log], [0x0400, 0x6980, []]);
});

test('#6648 a program\'s byte outside the device\'s memory is refused when loaded', () => {
  assert.throws(() => new Msp430('MSP430G2553').load(new Map([[0x0500, 1]])), /^Error: the program has a byte at 0x500, outside the MSP430G2553's memory$/);
  assert.throws(() => new Msp430('MSP430FR2433').load(new Map([[0x1000, 1]])), /^Error: the program has a byte at 0x1000, outside the MSP430FR2433's memory$/);
  assert.equal(ORG[FR2433], 0xc400);
  const { bytes } = assemble('\t.org 0xC400\n\tnop\n', { x: true });
  assert.doesNotThrow(() => new Msp430('MSP430FR2433').load(bytes));
});
