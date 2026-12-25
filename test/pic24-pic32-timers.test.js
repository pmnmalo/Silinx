// The PIC32MX's clocks (#5506, packages/silinx-pic24/src/pic32/clock.js, against DS61112H and the data sheet's section 26), its
// change notification (notify.js, DS61120D 12.3.9), its timers (timers.js, DS61105F) and WAIT's two modes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { m32, texts, chip, put, get, enable, unlock, CONFIG } from './pic24-pic32-lib.mjs';

/** DEVCFG1 with an oscillator (FNOSC), and others of its fields. */
const cfg1 = (fnosc, { posc = 1, pbdiv = 0, sosc = 0, fcksm = 1 } = {}) => ((CONFIG.DEVCFG1 & ~0xf327) | fnosc | (posc << 8) | (pbdiv << 12) | (sosc << 5) | (fcksm << 14)) >>> 0;
const cfg2 = (idiv, mult, odiv) => ((CONFIG.DEVCFG2 & ~0x70077) | idiv | (mult << 4) | (odiv << 16)) >>> 0;
const flag = (pic, name) => pic.interrupts.flag(name);
/** Cycles until a request's flag is set, its flag cleared after. */
function until(pic, name, most = 1e6) {
  const c0 = pic.cpu.cycles;
  while (!flag(pic, name)) { if (pic.cpu.cycles - c0 > most) return null; pic.cpu.step(); }
  const n = { T1: 4, T2: 8, T3: 12, T4: 16, T5: 20 }[name];
  put(pic, 'IFS0CLR', 1 << n);
  return pic.cpu.cycles - c0;
}

test('#5506 the clocks that the configuration words choose, and OSCCON after a reset', () => {
  const clocks = (config, options) => { const { clock, cpu } = chip([], { config, ...options }); return [clock.hz, clock.pbHz, texts(cpu)]; };
  assert.deepEqual(clocks({}), [8e6, 8e6, []]);
  // the Explorer 16's: 8 MHz / 2 x 20 / 1, or x 18, PBCLK by 2
  assert.deepEqual(clocks({ DEVCFG1: cfg1(3, { pbdiv: 1 }), DEVCFG2: cfg2(1, 5, 0) }), [80e6, 40e6, []]);
  assert.deepEqual(clocks({ DEVCFG1: cfg1(3, { pbdiv: 3 }), DEVCFG2: cfg2(1, 3, 1) }), [36e6, 4.5e6, []]);
  assert.deepEqual([0, 1, 4, 5, 6, 7].map((f) => clocks({ DEVCFG1: cfg1(f), DEVCFG2: cfg2(0, 5, 1) })[0]), [8e6, 40e6, 32768, 31250, 5e5, 4e6]);
  const pic = chip([], { config: { DEVCFG1: cfg1(3, { pbdiv: 1, sosc: 1 }), DEVCFG2: cfg2(1, 5, 0) } });
  assert.equal(get(pic, 'OSCCON'), 0x014d3322);   // FRCDIV 1, SOSCRDY, PBDIV 1, PLLMULT 5, COSC = NOSC = 3, SLOCK, SOSCEN
});

test('#5506 the clocks out of the data sheet\'s limits, or with no crystal, said', () => {
  const said = (config, options) => texts(chip([], { config, ...options }).cpu);
  assert.deepEqual(said({ DEVCFG1: cfg1(3), DEVCFG2: cfg2(0, 0, 1) }), ["warning: the PLL's input is 8 MHz (FPLLIDIV): the data sheet asks for 4 to 5 MHz"]);
  assert.deepEqual(said({ DEVCFG1: cfg1(3), DEVCFG2: cfg2(1, 7, 0) }), ["warning: the system clock is 96 MHz: the chip's most is 80 MHz"]);
  const none = "warning: the configuration's oscillator, the primary oscillator, has no crystal or is off (POSCMOD): the chip runs from the FRC here";
  assert.deepEqual([said({ DEVCFG1: cfg1(2, { posc: 3 }) }), said({}, { crystals: { posc: 0 } })], [[none], [none]]);
});

test('#5506 the system\'s registers locked until SYSKEY\'s two keys, one right after the other', () => {
  const pic = chip([], { config: { DEVCFG1: cfg1(0) } });
  put(pic, 'OSCCONSET', 0x100000);
  assert.equal(pic.clock.pb, 1);
  assert.deepEqual(texts(pic.cpu), ['warning: OSCCON, OSCTUN or RSWRST is written with the system locked: ignored (SYSKEY is given 0xAA996655, then 0x556699AA, first)']);
  put(pic, 'SYSKEY', 0xaa996655); get(pic, 'IFS0'); put(pic, 'SYSKEY', 0x556699aa);
  put(pic, 'OSCCONSET', 0x100000);
  assert.equal(pic.clock.pb, 1, 'an access between the keys');
  unlock(pic);
  put(pic, 'OSCCONSET', 0x100000); put(pic, 'OSCTUN', 31);
  assert.deepEqual([pic.clock.pb, pic.clock.hz], [4, 9e6]);
  put(pic, 'SYSKEY', 0x33333333);
  put(pic, 'OSCTUN', 0);
  assert.equal(pic.clock.hz, 9e6, 'locked again');
  pic.reset();
  assert.deepEqual([pic.clock.pb, pic.clock.hz, pic.clock.unlocked], [1, 8e6, false]);
});

test('#5506 a clock switch: after the new source\'s start; what the chip refuses, said', () => {
  const pic = chip([], { config: { DEVCFG1: cfg1(0), DEVCFG2: cfg2(1, 5, 0) } }), to = (s) => { unlock(pic); put(pic, 'OSCCONCLR', 0x700); put(pic, 'OSCCONSET', (s << 8) | 1); };
  to(3);
  assert.deepEqual([pic.clock.hz, get(pic, 'OSCCON') & 1], [8e6, 1]);
  pic.run(17000);                                 // 1024 periods of 8 MHz and 2 ms: 17024 cycles
  assert.equal(pic.clock.hz, 8e6);
  pic.run(100);
  assert.deepEqual([pic.clock.hz, get(pic, 'OSCCON') & 0x7721], [80e6, 0x3320]);
  to(1);
  assert.deepEqual([pic.clock.hz, get(pic, 'OSCCON') & 1], [80e6, 0]);
  to(3);
  assert.equal(get(pic, 'OSCCON') & 1, 0, 'the same source');
  to(5); pic.run(10);
  assert.equal(pic.clock.hz, 31250);
  assert.deepEqual(texts(pic.cpu), ['warning: a switch from the PLL to the PLL: the chip does not do it, through another source first']);
  const said = (config, before = 0) => { const p = chip([], { config }); unlock(p); put(p, 'OSCCONSET', before); put(p, 'OSCCONCLR', 0x700); put(p, 'OSCCONSET', 0x201); p.run(1e5); return [p.clock.hz, get(p, 'OSCCON') & 1, texts(p.cpu)]; };
  assert.deepEqual(said({ DEVCFG1: cfg1(0, { fcksm: 3 }) }), [8e6, 0, ["warning: OSCCON's OSWEN is set with the clock switching off (FCKSM): the clock stays"]]);
  assert.deepEqual(said({ DEVCFG1: cfg1(0) }, 0x80), [8e6, 0, ["warning: OSCCON's OSWEN is set with the clock locked (CLKLOCK): the clock stays"]]);
  assert.deepEqual(said({ DEVCFG1: cfg1(0, { posc: 3 }) }), [8e6, 1, ['warning: a switch to the primary oscillator, which has no crystal or is off (POSCMOD): it never ends, OSWEN stays set']]);
  const on = chip([], { config: { DEVCFG1: cfg1(3), DEVCFG2: cfg2(1, 5, 0) } });
  unlock(on); put(on, 'OSCCONINV', 0x10000);
  assert.deepEqual([on.clock.hz, texts(on.cpu)], [80e6, ["warning: OSCCON's PLLMULT or PLLODIV is changed with the PLL in use: it takes them at the next switch to it"]]);
});

test('#5506 the change notification: a pin that differs from its PORT\'s last read holds the request; the read ends it', () => {
  const pic = chip();
  pic.ports.setInput('RD6', 0);
  put(pic, 'CNCON', 0x8000); put(pic, 'CNEN', (1 << 15) | (1 << 4)); put(pic, 'CNPUE', 1 << 15);
  assert.equal(flag(pic, 'CN'), 0);
  pic.ports.setInput('RD6', null);
  assert.equal(flag(pic, 'CN'), 1, 'the pull-up\'s 1');
  put(pic, 'IFS1CLR', 1);
  assert.equal(flag(pic, 'CN'), 1, 'held');
  assert.equal(get(pic, 'PORTD'), 0x40);
  put(pic, 'IFS1CLR', 1);
  assert.equal(flag(pic, 'CN'), 0);
  pic.ports.setInput('RD7', 1);
  assert.equal(flag(pic, 'CN'), 0, 'CN16 is not enabled');
  pic.ports.setInput('RB2', 1);
  assert.equal(flag(pic, 'CN'), 0, 'an analog pin');
  put(pic, 'AD1PCFG', 0xffff);
  assert.equal(flag(pic, 'CN'), 1, 'CN4');
  get(pic, 'PORTB'); put(pic, 'IFS1CLR', 1); put(pic, 'CNCONCLR', 0x8000);
  pic.ports.setInput('RD6', 0);
  assert.equal(flag(pic, 'CN'), 0, 'the module off');
  put(pic, 'CNCON', 0x8000);
  assert.equal(flag(pic, 'CN'), 1);
  assert.deepEqual(texts(pic.cpu), []);
});

test('#5506 the external interrupts\' pins', () => {
  const pic = chip();
  put(pic, 'INTCON', 0x1f);
  ['RF6', 'RE8', 'RE9', 'RA14', 'RA15'].forEach((pin, n) => {
    pic.ports.setInput(pin, 0);
    assert.equal(flag(pic, `INT${n}`), 0);
    pic.ports.setInput(pin, 1);
    assert.equal(flag(pic, `INT${n}`), 1, pin);
  });
});

test('#5506 a timer: PRx + 1 counts of PBCLK by its prescaler; its flag after its match', () => {
  for (const [n, con, pb, tick] of [[1, 0, 1, 1], [1, 0x10, 1, 8], [1, 0x30, 2, 512], [2, 0, 2, 2], [3, 0x10, 1, 2], [4, 0x60, 1, 64], [5, 0x70, 1, 256]]) {
    const pic = chip([], { config: { DEVCFG1: cfg1(2, { pbdiv: Math.log2(pb) }) } }), name = `T${n}`;
    put(pic, `PR${n}`, 99); put(pic, `T${n}CON`, 0x8000 | con);
    const first = until(pic, name), latency = pb + 2 + (n === 1 ? tick / 2 : 0);
    assert.ok(Math.abs(first - (99 * tick + latency)) <= 3, `${name} ${con}: ${first}`);
    let sum = 0;
    for (let i = 0; i < 10; i++) sum += until(pic, name);
    assert.ok(Math.abs(sum - 1000 * tick) <= 3, `${name} ${con}: 10 periods ${sum}`);
  }
});

test('#5506 a timer\'s count: read, written by halves, stopped, past its period; none of its interrupts with a period of 0', () => {
  const pic = chip();
  put(pic, 'PR2', 1000); put(pic, 'T2CON', 0x8000);
  pic.run(500);
  const v = get(pic, 'TMR2');
  assert.ok(v >= 499 && v <= 502, `${v}`);
  put(pic, 'T2CONCLR', 0x8000);
  const stopped = get(pic, 'TMR2');
  pic.run(100);
  assert.equal(get(pic, 'TMR2'), stopped);
  put(pic, 'TMR2', 0x12, 1, 1);
  assert.equal(get(pic, 'TMR2'), 0x1200 | (stopped & 0xff));
  put(pic, 'TMR2', 0xfff0); put(pic, 'IFS0CLR', 1 << 8); put(pic, 'T2CONSET', 0x8000);
  const past = until(pic, 'T2');
  assert.ok(Math.abs(past - (16 + 1000 + 3)) <= 3, `up to 0xffff, 0, then the period: ${past}`);
  put(pic, 'T2CON', 0); put(pic, 'PR2', 0); put(pic, 'TMR2', 0); put(pic, 'T2CON', 0x8000);
  assert.deepEqual([until(pic, 'T2', 1e5), get(pic, 'TMR2')], [null, 0]);
  pic.reset();
  assert.deepEqual([get(pic, 'PR2'), get(pic, 'TMR2'), get(pic, 'T2CON')], [0xffff, 0, 0]);
});

test('#5506 a pair of timers of 32 bits: its count and period words, the second\'s interrupt', () => {
  const pic = chip();
  put(pic, 'T4CON', 8); put(pic, 'PR4', 0x00012345);
  assert.deepEqual([get(pic, 'PR4'), get(pic, 'PR5')], [0x12345, 1]);
  put(pic, 'TMR4', 0x00011000);
  assert.deepEqual([get(pic, 'TMR4'), get(pic, 'TMR5')], [0x11000, 1]);
  put(pic, 'T4CONSET', 0x8000);
  const n = until(pic, 'T5');
  assert.ok(Math.abs(n - (0x1345 + 3)) <= 3, `${n}`);
  assert.equal(flag(pic, 'T4'), 0);
  assert.ok(Math.abs(until(pic, 'T5') - 0x12346) <= 3);
  put(pic, 'T4CON', 0);
  put(pic, 'TMR4', 0x54321);
  assert.deepEqual([get(pic, 'TMR4'), get(pic, 'TMR5')], [0x4321, 0], 'apart again, 16 bits each');
});

test('#5506 the external clocks: TxCK\'s rises by the prescaler; Timer1 by the secondary oscillator; a gated time', () => {
  const pic = chip(), pulse = (pin, times) => { for (let i = 0; i < times; i++) { pic.ports.setInput(pin, 1); pic.ports.setInput(pin, 0); } };
  pic.ports.setInput('RC2', 0);
  put(pic, 'PR3', 4); put(pic, 'T3CON', 0x8012);  // TCS, by 2
  pulse('RC2', 7);
  assert.deepEqual([get(pic, 'TMR3'), flag(pic, 'T3')], [3, 0]);
  pulse('RC2', 1); pic.run(10);
  assert.deepEqual([get(pic, 'TMR3'), flag(pic, 'T3')], [4, 1]);
  pulse('RC2', 2);
  assert.equal(get(pic, 'TMR3'), 0);
  // the 32.768 kHz: a second, counted by 1 up to 32767
  const s = chip([], { config: { DEVCFG1: cfg1(2, { sosc: 1 }) } });
  put(s, 'PR1', 0x7fff); put(s, 'T1CON', 0x8002);
  until(s, 'T1', 1e7);
  assert.ok(Math.abs(until(s, 'T1', 1e7) - 8e6) <= 3);
  // T2CK high for 250 cycles: two periods of 101, and 48
  put(pic, 'T2CON', 0x8080); put(pic, 'PR2', 100);
  pic.run(50);
  assert.equal(get(pic, 'TMR2'), 0);
  pic.ports.setInput('RC1', 1); pic.run(250);
  assert.equal(flag(pic, 'T2'), 0, 'none at the period');
  const held = get(pic, 'TMR2');
  pic.ports.setInput('RC1', 0); pic.run(10);
  assert.ok(Math.abs(held - 48) <= 3, `${held}`);
  assert.deepEqual([flag(pic, 'T2'), get(pic, 'TMR2')], [1, held]);
});

test('#5506 WAIT: Idle with the timers running but those with SIDL; Sleep with Count and all but an unsynchronised Timer1 stopped', () => {
  const pic = chip([m32('WAIT')], { config: { DEVCFG1: cfg1(2, { sosc: 1 }) } });
  put(pic, 'T2CON', 0x8000); put(pic, 'T3CON', 0xa000);
  pic.run(1000);
  assert.equal(pic.asleep, 'idle');
  assert.deepEqual([get(pic, 'TMR2') > 990, get(pic, 'TMR3') < 10], [true, true]);
  pic.reset(); pic.cpu.cp0.status = 1;
  assert.equal(pic.asleep, null);
  unlock(pic); put(pic, 'OSCCONSET', 0x10);
  put(pic, 'INTCON', 0x1000); put(pic, 'PR1', 99); put(pic, 'T1CON', 0x8002); put(pic, 'T2CON', 0x8000); put(pic, 'T4CON', 0x8000);
  pic.run(1000);
  const count = pic.cpu.cp0.count, t2 = get(pic, 'TMR2');
  assert.equal(pic.asleep, 'sleep');
  pic.run(10000);
  assert.deepEqual([pic.cpu.cp0.count, get(pic, 'TMR2'), get(pic, 'TMR1') > 30], [count, t2, true]);
  enable(pic, 'T1', 0);
  pic.run(30000);
  assert.deepEqual([flag(pic, 'T1'), pic.asleep], [1, 'sleep'], 'priority 0');
  pic.cpu.cp0.status |= 0x400;
  enable(pic, 'T1', 1);
  assert.equal(pic.asleep, 'idle', 'no higher than the core\'s: Idle');
  enable(pic, 'T1', 2);
  pic.run(5);
  assert.equal(pic.asleep, null);
});

test('#5506 the resets: RCON\'s causes kept until cleared; the program\'s own, unlocked, by a read', () => {
  const pic = chip();
  assert.equal(get(pic, 'RCON'), 3);
  pic.reset();
  assert.equal(get(pic, 'RCON'), 0x83, 'MCLR');
  put(pic, 'RCONCLR', 0x83);
  put(pic, 'RSWRSTSET', 1); get(pic, 'RSWRST'); pic.run(10);
  assert.deepEqual([get(pic, 'RCON'), texts(pic.cpu).length], [0, 1], 'locked');
  put(pic, 'TRISD', 0);
  unlock(pic); put(pic, 'RSWRSTSET', 1); pic.run(10);
  assert.deepEqual([get(pic, 'RCON'), get(pic, 'TRISD')], [0, 0], 'armed only');
  get(pic, 'RSWRST'); pic.run(10);
  assert.deepEqual([get(pic, 'RCON'), get(pic, 'TRISD'), get(pic, 'RSWRST')], [0x40, 0xffff, 0]);
  pic.reset('POR');
  assert.equal(get(pic, 'RCON'), 3);
});

test('#5506 the watchdog: 1.024 ms times its postscaler; cleared, off; a reset, or in WAIT an interrupt that goes on after it', () => {
  const ms = 8000, wdt = (scale, on) => ({ config: { DEVCFG1: (CONFIG.DEVCFG1 | (scale << 16) | (on << 23)) >>> 0 } });
  const pic = chip([], wdt(1, 0));
  assert.equal(get(pic, 'WDTCON'), 4);
  pic.run(3 * ms);
  assert.equal(get(pic, 'RCON'), 3, 'off');
  put(pic, 'WDTCONSET', 0x8000);
  for (let i = 0; i < 4; i++) { pic.run(2 * ms); put(pic, 'WDTCONSET', 1); }
  assert.deepEqual([get(pic, 'RCON'), get(pic, 'WDTCON'), texts(pic.cpu)], [3, 0x8004, []]);
  pic.run(2.06 * ms);
  assert.deepEqual([get(pic, 'RCON'), get(pic, 'WDTCON'), texts(pic.cpu)], [0x13, 4, ["info: the watchdog's 2.048 ms have passed: a reset"]]);
  const always = chip([], wdt(0, 1));
  put(always, 'WDTCONCLR', 0x8000);
  assert.equal(get(always, 'WDTCON'), 0x8000);
  always.run(1.03 * ms);
  assert.equal(get(always, 'RCON'), 0x13);
  // the start tells a wake (RCON's WDTO with IDLE) and returns by ERET to after the WAIT, where r16 counts
  const start = [m32('LUI', { t: 8, i: 0xbf80 }), m32('ORI', { s: 8, t: 8, i: 0xf600 }), m32('LW', { s: 8, t: 9, i: 0 }), m32('ANDI', { s: 9, t: 9, i: 0x10 }), m32('BEQ', { s: 9, i: 2 }), 0,
    m32('ERET'), m32('WAIT'), m32('ADDIU', { s: 16, t: 16, i: 1 })];
  const waits = chip(start, wdt(0, 1));
  waits.run(100);
  assert.deepEqual([waits.asleep, waits.cpu.r[16]], ['idle', 0]);
  waits.run(ms * 1.03);
  assert.deepEqual([waits.asleep, waits.cpu.r[16], get(waits, 'RCON'), waits.cpu.cp0.status & 0x80000], [null, 1, 0x17, 0x80000]);
  assert.deepEqual(texts(waits.cpu), ["info: the watchdog's 1.024 ms have passed: it wakes the program"]);
});
