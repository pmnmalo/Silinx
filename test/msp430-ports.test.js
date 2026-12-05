// The MSP430 emulator's ports (#6648, packages/silinx-msp430/src/ports.js): an output's level and its changes told, an
// input's pull-up (PxREN with PxOUT), a button's falling edge setting PxIFG and its interrupt (the G2553's flag cleared
// by the handler, the FR2433's by reading P1IV, its order), PxSEL giving a pin to a peripheral (the data sheets' tables),
// the G2553's P2.6 and P2.7 its crystal's from reset, the FR2433's LOCKLPM5 holding the pins until cleared and the
// program told when it never is; an unknown pin refused.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { G2553, FR2433, DEVICES, cpuWith } from './msp430-lib.mjs';

// each device's P1 registers and its P1 vector
const P1 = {
  [G2553]: { in: '&0x0020', out: '&0x0021', dir: '&0x0022', ifg: '&0x0023', ies: '&0x0024', ie: '&0x0025', ren: '&0x0027', sel: '&0x0026', vector: '0xFFE4', unlock: '' },
  [FR2433]: { in: '&0x0200', out: '&0x0202', dir: '&0x0204', ifg: '&0x021C', ies: '&0x0218', ie: '&0x021A', ren: '&0x0206', sel: '&0x020C', vector: '0xFFDC', unlock: '\tbic #1, &0x0130\n' },
};

for (const device of DEVICES) {
  const p = P1[device];
  test(`#6648 ${device}: P1.0 an output, its changes told; P1.3 an input with its pull-up, a button's falling edge: P1IFG and the interrupt`, () => {
    const { cpu } = cpuWith(device, `
      bis.b #0x01, ${p.dir}
      bis.b #0x08, ${p.ren}       ; P1.3's resistor
      bis.b #0x08, ${p.out}       ; a pull-up
${p.unlock}      bis.b #0x01, ${p.out}       ; P1.0 on
      bis.b #0x08, ${p.ies}       ; falling edge
      clr.b ${p.ifg}              ; (P1.0's own rising edge set its flag too)
      bis.b #0x08, ${p.ie}
      bis #0x18, SR               ; LPM0 with GIE
      jmp $
isr:  ${device === FR2433 ? 'mov &0x020E, R11        ; P1IV, its flag cleared' : 'bic.b #0x08, &0x0023'}
      xor.b #0x01, ${p.out}
      inc R10
      reti`, { vectors: `\t.org ${p.vector}\n\t.word isr`, init: true });
    const changes = [];
    cpu.ports.onChange((pin, v) => changes.push(`${pin}=${v}`));
    while (!cpu.sleeping) cpu.step();
    assert.deepEqual(changes, ['P1.0=0', 'P1.0=1'], 'an output at its PxOUT, 0, then set');
    assert.deepEqual([cpu.ports.level('P1.0'), cpu.ports.level('P1.3'), cpu.ports.driven('P1.3')], [1, 1, null]);
    assert.equal(cpu.bus.read8(parseInt(p.in.slice(1))) & 0x09, 0x09);
    // the button pressed (P1.3 to ground): the flag, the interrupt, the LED toggled
    cpu.ports.setInput('P1.3', 0);
    assert.equal(cpu.bus.read8(parseInt(p.ifg.slice(1))) & 0x08, 0x08);
    while (cpu.r[10] === 0) cpu.step();
    assert.equal(cpu.bus.read8(parseInt(p.ifg.slice(1))) & 0x08, 0, 'cleared by the handler');
    assert.deepEqual(changes, ['P1.0=0', 'P1.0=1', 'P1.0=0']);
    if (device === FR2433) assert.equal(cpu.r[11], 2 * (3 + 1), 'P1IV: 2 × (bit + 1)');
    // released (its pull-up: a rising edge, not the one chosen): no interrupt
    cpu.ports.setInput('P1.3', null);
    assert.equal(cpu.ports.level('P1.3'), 1);
    cpu.run(1000);
    assert.equal(cpu.r[10], 1);
  });

  test(`#6648 ${device}: PxSEL gives a pin to a peripheral (its function said by name); an unknown pin refused`, () => {
    const { cpu } = cpuWith(device, '\tjmp $', { init: true });
    const pwm = device === FR2433 ? 'P1.1' : 'P1.6';
    assert.equal(cpu.ports.selected(pwm), null);
    if (device === FR2433) { cpu.bus.write8(0x020c, 0x02); cpu.bus.write8(0x0204, 0x02); cpu.bus.write16(0x0130, 0); }
    else { cpu.bus.write8(0x0026, 0x40); cpu.bus.write8(0x0022, 0x40); }
    assert.equal(cpu.ports.selected(pwm), 'TA0.1');
    assert.equal(cpu.ports.driven(pwm), 0, 'the timer\'s output unit, 0 from reset');
    const uart = device === FR2433 ? ['P1.4', 0x020a, 0x10] : ['P1.2', 0x0026, 0x04];
    cpu.bus.write8(uart[1], cpu.bus.read8(uart[1]) | uart[2]);
    if (device === G2553) cpu.bus.write8(0x0041, 0x04);
    assert.equal(cpu.ports.selected(uart[0]), 'UCA0TXD');
    assert.equal(cpu.ports.driven(uart[0]), 1, 'the UART\'s line idles high');
    assert.throws(() => cpu.ports.level('P4.0'), new RegExp(`^Error: the ${device} has no pin P4\\.0$`));
    assert.ok(cpu.ports.names.includes('P2.5'));
  });
}

test('#6648 the G2553\'s P2.6 and P2.7: XIN and XOUT from reset (P2SEL 0xC0), P2.6 alone TA0.1; no P3 pins on its DIP-20', () => {
  const { cpu } = cpuWith(G2553, '\tjmp $', { init: true });
  assert.equal(cpu.bus.read8(0x002e), 0xc0);
  assert.equal(cpu.ports.selected('P2.6'), 'XIN');
  cpu.bus.write8(0x002e, 0x40);
  cpu.bus.write8(0x002a, 0x40);
  assert.equal(cpu.ports.selected('P2.6'), 'TA0.1');
  assert.deepEqual(cpu.ports.names, ['P1.0', 'P1.1', 'P1.2', 'P1.3', 'P1.4', 'P1.5', 'P1.6', 'P1.7', 'P2.0', 'P2.1', 'P2.2', 'P2.3', 'P2.4', 'P2.5', 'P2.6', 'P2.7']);
});

test('#6648 the FR2433\'s LOCKLPM5: the pins not driven until the program clears it; a program that never does is told; its P1..P3', () => {
  const { cpu } = cpuWith(FR2433, `
      bis.b #0x01, &0x0204
      bis.b #0x01, &0x0202
      jmp $`, { init: true });
  cpu.run(2000);
  assert.equal(cpu.ports.driven('P1.0'), null);
  assert.equal(cpu.bus.read16(0x0130), 1);
  assert.deepEqual(cpu.log, []);
  cpu.run(200000);
  assert.deepEqual(cpu.log, ['the pins are not driven: PM5CTL0\'s LOCKLPM5 is still set (the program clears it after configuring them, PM5CTL0 &= ~LOCKLPM5)']);
  cpu.bus.write16(0x0130, 0);
  assert.equal(cpu.ports.driven('P1.0'), 1);
  // (a PUC keeps it cleared; a power-on sets it again)
  cpu.reset('a test\'s');
  assert.equal(cpu.bus.read16(0x0130), 0);
  cpu.reset('power-on');
  assert.equal(cpu.bus.read16(0x0130), 1);
  assert.equal(cpu.ports.names.length, 19);
  assert.deepEqual(cpu.ports.names.slice(-3), ['P3.0', 'P3.1', 'P3.2']);
});
