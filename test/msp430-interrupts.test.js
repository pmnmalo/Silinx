// The MSP430 emulator's interrupts and low-power modes (#6648): an interrupt accepted after the instruction, the
// highest vector first, a maskable one with GIE only, an NMI's always; PC and SR pushed, SR cleared (the CPUXv2 keeping
// SCG0), the vector's address in PC, 6 cycles; RETI's 5; the instruction after EINT run first (SLAU144 §2.2.3,
// SLAU445 §1.3.4); the CPU off in LPM0-LPM4 until an interrupt, back to sleep after RETI unless the handler cleared
// CPUOFF in the stacked SR.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { G2553, FR2433, DEVICES, WDTCTL, cpuWith } from './msp430-lib.mjs';

// a maskable vector and an NMI's on each device
const TIMER = { [G2553]: 0xfff2, [FR2433]: 0xfff8 };
const NMI = { [G2553]: 0xfffc, [FR2433]: 0xfffa };
const hex = (v) => `0x${v.toString(16)}`;

function setup(device, main, isr = 'isr: inc R10\n\treti') {
  const { cpu, symbols } = cpuWith(device, `${main}\n${isr}\nnmi: inc R11\n\treti`,
    { vectors: `\t.org ${hex(TIMER[device])}\n\t.word isr\n\t.org ${hex(NMI[device])}\n\t.word nmi` });
  // (the watchdog held, as a program does first, through the bus: no instruction; else, counting from the reset, it
  // would wake an LPM0 and reset the device, wdt.js)
  cpu.bus.write16(WDTCTL[device], 0x5a80);
  const src = (vector) => {
    const s = { vector, flag: false, accepted: 0, pending: () => s.flag, accept: () => { s.flag = false; s.accepted++; } };
    return cpu.addInterrupt(s);
  };
  return { cpu, symbols, timer: src(TIMER[device]), nmi: src(NMI[device]) };
}

for (const device of DEVICES) {
  test(`#6648 ${device}: an interrupt with GIE: PC and SR pushed, SR cleared, the handler, 6 cycles; RETI back, 5 cycles`, () => {
    const { cpu, symbols, timer } = setup(device, `
      bis #0x48, SR        ; GIE and SCG0
      nop
main: jmp main`);
    cpu.step(); cpu.step();
    timer.flag = true;
    const sp = cpu.r[1], sr = cpu.r[2];
    assert.equal(cpu.step(), 6);
    assert.equal(cpu.pc, symbols.get('isr'));
    assert.equal(timer.accepted, 1);
    assert.equal(cpu.r[1], sp - 4);
    assert.deepEqual([cpu.bus.read16(cpu.r[1] + 2), cpu.bus.read16(cpu.r[1])], [symbols.get('main'), sr]);
    assert.equal(cpu.r[2], device === FR2433 ? 0x40 : 0, 'SR cleared (the CPUXv2 keeps SCG0)');
    cpu.step();
    assert.equal(cpu.step(), 5, 'RETI');
    assert.deepEqual([cpu.pc, cpu.r[2], cpu.r[1], cpu.r[10]], [symbols.get('main'), sr, sp, 1]);
  });

  test(`#6648 ${device}: no maskable interrupt without GIE; an NMI's always; the highest vector first`, () => {
    const { cpu, symbols, timer, nmi } = setup(device, 'main: jmp main');
    timer.flag = true;
    for (let i = 0; i < 5; i++) cpu.step();
    assert.deepEqual([timer.accepted, cpu.pc], [0, symbols.get('main')]);
    nmi.flag = true;
    cpu.step();
    assert.deepEqual([nmi.accepted, timer.accepted, cpu.pc], [1, 0, symbols.get('nmi')]);
    cpu.r[2] |= 8;
    nmi.flag = true;
    cpu.step();
    assert.equal(nmi.accepted, 2, 'the NMI\'s vector is higher than the timer\'s');
  });

  test(`#6648 ${device}: the instruction after EINT runs before a pending interrupt is accepted`, () => {
    const { cpu, symbols, timer } = setup(device, `
      eint
      mov #1, R5
      mov #2, R6
main: jmp main`);
    timer.flag = true;
    cpu.step();
    assert.equal(cpu.step(), 1);
    assert.deepEqual([cpu.r[5], cpu.r[6]], [1, 0]);
    assert.equal(cpu.step(), 6);
    assert.equal(cpu.pc, symbols.get('isr'));
  });

  test(`#6648 ${device}: LPM0-LPM4 stop the CPU until an interrupt; a clock event wakes it at its time; back to sleep after RETI, or on when the handler clears CPUOFF in the stacked SR`, () => {
    for (const [lpm, bits] of [[0, 0x18], [3, 0xd8], [4, 0xf8]]) {
      const { cpu, symbols, timer } = setup(device, `
      bis #${hex(bits)}, SR     ; LPM${lpm} with GIE
      inc R12
main: jmp main`);
      cpu.step();
      assert.equal(cpu.sleeping, true);
      assert.equal(cpu.step(), 0, 'nothing to wake it: no time passes');
      const at = cpu.cycles;
      cpu.addClockEvent(() => { timer.flag = true; }, 100);
      assert.equal(cpu.step(), 100);
      assert.equal(cpu.cycles, at + 100);
      assert.equal(cpu.step(), 6, 'the interrupt at once');
      assert.equal(cpu.sleeping, false);
      cpu.step(); cpu.step();
      assert.equal(cpu.sleeping, true, `LPM${lpm} again after RETI`);
      assert.deepEqual([cpu.r[10], cpu.r[12]], [1, 0]);
    }
    const { cpu, timer } = setup(device, `
      bis #0x18, SR
      inc R12
main: jmp main`, 'isr: bic #0x10, 0(SP)\n\treti');
    cpu.step();
    timer.flag = true;
    // (the interrupt, BIC, RETI, INC)
    assert.deepEqual([cpu.step(), cpu.step(), cpu.step(), cpu.step()], [6, 5, 5, 1]);
    assert.deepEqual([cpu.sleeping, cpu.r[12]], [false, 1], 'the handler\'s BIC on the stacked SR: on after RETI');
  });
}

test('#6648 the CPUXv2 pushes PC bits 19:16 in the SR word\'s bits 15:12 and RETI restores all 20 bits', () => {
  const { cpu, symbols, timer } = setup(FR2433, 'main: jmp main', 'isr: reti');
  cpu.r[0] = 0x12344;
  cpu.r[2] = 0x0109;
  timer.flag = true;
  cpu.acceptInterrupt();
  assert.deepEqual([cpu.bus.read16(cpu.r[1] + 2), cpu.bus.read16(cpu.r[1])], [0x2344, 0x1109]);
  assert.equal(cpu.pc, symbols.get('isr'));
  cpu.step();
  assert.deepEqual([cpu.pc, cpu.r[2]], [0x12344, 0x0109]);
});

test('#6648 step(limit): asleep, the CPU sleeps to its next clock event or to the limit, whichever comes first (an input may come before the event)', () => {
  const { cpu } = setup(G2553, '\tbis #0x18, SR\n\tjmp $');
  cpu.step();
  const at = cpu.cycles;
  cpu.addClockEvent(() => {}, 1000);
  assert.equal(cpu.step(at + 300), 300, 'to the limit');
  assert.equal(cpu.cycles, at + 300);
  assert.equal(cpu.step(), 700, 'then to the event');
  assert.equal(cpu.step(at + 5000), 0, 'nothing to wake it: no time passes, the limit or not');
});
