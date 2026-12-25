// The devices of a circuit's live simulation (#5357, moved from core/circuit-sim.js's createCircuitSim as they were):
// the parts whose behaviour is a model of their own, not gates nor a module: a character LCD (#5330), a graphic OLED on
// I²C (#5336), a servo (#5347), a temperature sensor on I²C (#5342), a buzzer (#5454), an ultrasonic range sensor (#5456:
// its echo timed by its own wake-ups), a part package's serial display (#6504). Each set up as its part is read (its nets, its
// drivers), evaluated as a net it reads changes, and seen through the simulation's API (lcds, oleds, servos, sensors…).
// Isomorphic module.
import { createLcd } from './circuit-lcd.js';
import { createI2cPeripheral } from './circuit-i2c.js';
import { createSsd1306 } from './circuit-oled.js';
import { createLm75 } from './circuit-lm75.js';
import { createServo } from './circuit-servo.js';
import { createBuzzer } from './circuit-buzzer.js';
import { createMfs } from './circuit-shields.js';
import { createStepper } from './circuit-stepper.js';
import { createSdSpi } from './circuit-sd.js';
import { createSonar } from './circuit-sonar.js';
import { createPir } from './circuit-pir.js';
import { createDht } from './circuit-dht.js';
import { createUartRx } from './circuit-uart.js';
import { onStep } from './circuit-parts.js';
import { createDac121, createAd7476, dacOutput } from './circuit-pmod.js';
import { COMPARATOR_TIE } from './circuit-analog-devices.js';

/**
 * A device of a part, or null (another part): { ic, reads } (its state, as createCircuitSim's ics; the nets it reads).
 * at(name): its pin's net; addDriver(net, value, strength): a driver of a net; level(net): a net's level now.
 */
export function setupDevice(p, d, { at, addDriver, level }) {
  // (the Pmod DA2, #5384: its two DACs fed by SYNC, SCLK and their DIN; its outputs the analog side's sources)
  if (d.type === 'pmod-da2') {
    const ic = { part: p, def: d, da2: [createDac121(), createDac121()], vcc: at('VCC'), gnd: at('GND'), sync: at('SYNC'), sclk: at('SCLK'), din: [at('DINA'), at('DINB')], was: false };
    return { ic, reads: [ic.vcc, ic.gnd, ic.sync, ic.sclk, ...ic.din] };
  }
  // (the Pmod AD1, #5384: its two ADCs sampling A0 and A1 as CS falls, D0 and D1 driven)
  if (d.type === 'pmod-ad1') {
    const ic = { part: p, def: d, ad1: [createAd7476(), createAd7476()], vcc: at('VCC'), gnd: at('GND'), cs: at('CS'), sck: at('SCK'), ain: [at('A0'), at('A1')],
      dout: [addDriver(at('D0'), 'Z', 's', 0), addDriver(at('D1'), 'Z', 's', 0)] };
    return { ic, reads: [ic.vcc, ic.gnd, ic.cs, ic.sck] };
  }
  // (an LM393, #5384: its comparators evaluated at each update, their outputs open collector)
  if (d.comparators) {
    const n = (k) => at(d.pins.find((q) => q.n === k).name);
    const ic = { part: p, def: d, cmp: d.comparators.map((c) => ({ plus: n(c.plus), minus: n(c.minus), out: addDriver(n(c.out), 'Z', 's', d.tpd) })), vcc: at('VCC'), gnd: at('GND') };
    return { ic, reads: [ic.vcc, ic.gnd] };
  }
  // (a character LCD, #5330: its controller, a write on E's falling edge while powered)
  if (d.kind === 'lcd') {
    const ic = { part: p, def: d, lcd: createLcd({ cols: d.cols, rows: d.rows }), vcc: at('VDD'), gnd: at('VSS'), e: at('E'), rs: at('RS'),
      bus: ['D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7'].map(at), was: { e: null, on: false } };
    return { ic, reads: [ic.vcc, ic.gnd, ic.e] };
  }
  // (a graphic OLED, #5336: its I²C peripheral on SCL and SDA, its ACK pulling SDA low, its controller fed each byte)
  if (d.kind === 'oled') {
    const oled = createSsd1306();
    const ic = { part: p, def: d, oled, vcc: at('VCC'), gnd: at('GND'), scl: at('SCL'), sda: at('SDA'), sdaDrv: addDriver(at('SDA'), 'Z'),
      bus: createI2cPeripheral(d.address, { onStart: () => oled.start(), onByte: (b) => oled.write(b) }), was: false };
    return { ic, reads: [ic.vcc, ic.gnd, ic.scl, ic.sda] };
  }
  // (a servo, #5347: its signal's pulses measured, its arm moving)
  if (d.kind === 'servo') {
    const ic = { part: p, def: d, servo: createServo(), vcc: at('VCC'), gnd: at('GND'), sig: at('SIG'), prev: null, was: false };
    return { ic, reads: [ic.vcc, ic.gnd, ic.sig] };
  }
  // (a buzzer, #5454: its +'s edges measured while its − is at 0, its tone)
  if (d.kind === 'sd') {   // (an SD card, #5477: SCK's and CS's changes read, MOSI read at them, MISO driven)
    const ic = { part: p, def: d, sd: createSdSpi(), vcc: at('VCC'), gnd: at('GND'), sck: at('SCK'), mosi: at('MOSI'), cs: at('CS'), miso: addDriver(at('MISO'), 'Z'), was: false };
    return { ic, reads: [ic.vcc, ic.gnd, ic.sck, ic.cs] };
  }
  if (d.kind === 'stepper') {   // (a stepper motor, #5476: its coils' inputs read while it is powered)
    const ic = { part: p, def: d, stepper: createStepper(), vcc: at('VCC'), gnd: at('GND'), ins: ['IN1', 'IN2', 'IN3', 'IN4'].map(at), was: false };
    return { ic, reads: [ic.vcc, ic.gnd, ...ic.ins] };
  }
  // (the Multi-function Shield, #6321: its 74HC595s clocked on D7, D8 read, latched on D4; its buzzer on D3, active low)
  if (d.type === 'mfs') {
    const ic = { part: p, def: d, mfs: createMfs(), vcc: at('5V'), gnd: at('GND'), data: at('D8'), clk: at('D7'), lat: at('D4'), bz: at('D3'), was: { on: false, clk: '0', lat: '0' } };
    return { ic, reads: [ic.vcc, ic.gnd, ic.clk, ic.lat, ic.bz] };
  }
  if (d.kind === 'buzzer') {
    const ic = { part: p, def: d, buzzer: createBuzzer(), sig: at('+'), ref: at('−'), was: false };
    return { ic, reads: [ic.sig, ic.ref] };
  }
  // (an ultrasonic range sensor, #5456: its trigger read, its echo driven at its own times)
  if (d.kind === 'sonar') {
    const ic = { part: p, def: d, sonar: createSonar({ cm: p.cm }), vcc: at('VCC'), gnd: at('GND'), trig: at('Trig'), echo: addDriver(at('Echo'), 'Z'), was: false };
    return { ic, reads: [ic.vcc, ic.gnd, ic.trig] };
  }
  // (a temperature and humidity sensor, #5470: DATA read while it does not answer, driven low at its own times)
  if (d.kind === 'dht') {
    const ic = { part: p, def: d, dht: createDht({ model: d.variant, temp: p.temp, hum: p.hum }), vcc: at('VCC'), gnd: at('GND'), data: at('DATA'), drv: addDriver(at('DATA'), 'Z'), was: false };
    return { ic, reads: [ic.vcc, ic.gnd, ic.data] };
  }
  // (a motion sensor, #5463: its input someone moving, its OUT driven at its own times)
  if (d.kind === 'pir') {
    const ic = { part: p, def: d, pir: createPir({ hold: p.hold, retrigger: p.retrigger }), vcc: at('VCC'), gnd: at('GND'), out: addDriver(at('OUT'), 'Z'), was: false };
    return { ic, reads: [ic.vcc, ic.gnd] };
  }
  // (a temperature sensor, #5342: its I²C peripheral at 0x48 + A2..A0, read too; its OS open drain)
  if (d.kind === 'sensor') {
    const lm75 = createLm75({ temp: p.temp });
    const addr = ['A0', 'A1', 'A2'].map(at);
    const ic = { part: p, def: d, lm75, vcc: at('VCC'), gnd: at('GND'), scl: at('SCL'), sda: at('SDA'), sdaDrv: addDriver(at('SDA'), 'Z'), osDrv: addDriver(at('OS'), 'Z'),
      bus: createI2cPeripheral(() => d.address | addr.reduce((v, net, k) => v | (level(net) === '1' ? 1 << k : 0), 0),
        { onStart: (read) => lm75.start(read), onByte: (b) => lm75.write(b), onRead: () => lm75.read() }), was: false };
    return { ic, reads: [ic.vcc, ic.gnd, ic.scl, ic.sda] };
  }
  // (a part package's serial text displays, #6504: each its pin read as a UART's, sampled at its own wake-ups)
  if (d.serials) {
    const ic = { part: p, def: d, serial: d.serials.map((s) => ({ name: s.name, net: at(d.pins.find((q) => q.n === s.pin).name), rx: createUartRx(s) })) };
    return { ic, reads: ic.serial.map((s) => s.net) };
  }
  return null;
}

/** A device evaluated (true), or not one (false). powered(ic), level(net), now() (ns), drive(driver, value), wake(at): the
 *  device evaluated again at its own time (#5456); input(k): its part's input k (#5463). */
export function evaluateDevice(ic, { powered, level, now, drive, wake, input, analog }) {
  if (ic.serial) {   // (each line's level now: a frame started, or a bit sampled at its middle)
    for (const s of ic.serial) { const at = s.rx.step(level(s.net), now()); if (at != null) wake(at); }
    return true;
  }
  if (ic.da2) {   // (unpowered: its outputs at 0 V; a word's 16th bit an output updated, the levels read again now)
    const on = powered(ic), lv = (net) => (level(net) === '1' ? '1' : '0');
    ic.da2.forEach((dac, k) => {
      const before = dac.state();
      const st = on ? dac.step(lv(ic.sync), lv(ic.sclk), lv(ic.din[k])) : before;
      if (on && st.writes !== before.writes) { analog.setSource(`${ic.part.id}:${k}`, dacOutput(st, analog.volts(ic.vcc))); wake(now()); }
      if (!on && ic.was) analog.setSource(`${ic.part.id}:${k}`, { volts: 0, ohms: 1 });
    });
    ic.was = on;
    return true;
  }
  if (ic.ad1) {   // (unpowered: D0 and D1 released)
    const on = powered(ic), lv = (net) => (level(net) === '1' ? '1' : '0');
    ic.ad1.forEach((adc, k) => drive(ic.dout[k], on ? adc.step(lv(ic.cs), lv(ic.sck), analog.volts(ic.ain[k]), analog.volts(ic.vcc)).out : 'Z'));
    return true;
  }
  if (ic.cmp) {   // (an output off while its IN+ is above its IN−, else low, equal inputs too, #9275; unpowered: off)
    const on = powered(ic);
    for (const c of ic.cmp) drive(c.out, on && !(analog.volts(c.plus) - analog.volts(c.minus) > COMPARATOR_TIE) ? '0' : 'Z');
    return true;
  }
  if (ic.lcd) {   // (its controller reset while unpowered; a write as E falls)
    const on = powered(ic), e = level(ic.e);
    if (!on) ic.lcd.reset();
    else if (ic.was.on && ic.was.e === '1' && e === '0') ic.lcd.write(level(ic.rs) === '1', ic.bus.reduce((v, net, k) => v | (level(net) === '1' ? 1 << k : 0), 0));
    ic.was = { e, on };
    return true;
  }
  if (ic.oled) {   // (its controller and its bus reset while unpowered; its ACK SDA's driver)
    const on = powered(ic);
    if (!on) { if (ic.was) { ic.oled.reset(); ic.bus.reset(); } drive(ic.sdaDrv, 'Z'); }
    else drive(ic.sdaDrv, ic.bus.feed(level(ic.scl), level(ic.sda)) ? '0' : 'Z');
    ic.was = on;
    return true;
  }
  if (ic.servo) {   // (its signal's edges while powered; unpowered: still)
    const on = powered(ic), v = level(ic.sig);
    if (!on) { if (ic.was) ic.servo.stop(now()); } else if (v !== ic.prev) ic.servo.edge(v, now());
    ic.prev = on ? v : null;
    ic.was = on;
    return true;
  }
  if (ic.sd) {   // (unpowered: MISO released, the card off; else its SPI side at each edge)
    if (!powered(ic)) { if (ic.was) ic.sd.off(); drive(ic.miso, 'Z'); ic.was = false; return true; }
    ic.was = true;
    const lv = (net) => (level(net) === '1' ? '1' : '0');
    drive(ic.miso, ic.sd.edge(lv(ic.sck), lv(ic.mosi), level(ic.cs) === '0' ? '0' : '1'));
    return true;
  }
  if (ic.stepper) {   // (its coils as its inputs while powered, none while not)
    const on = powered(ic);
    ic.stepper.coils(on ? ic.ins.reduce((b, net, k) => b | (level(net) === '1' ? 1 << k : 0), 0) : 0, now());
    return true;
  }
  if (ic.mfs) {   // (a rise of D7 shifts D8 in, a rise of D4 latches; the buzzer sounds while D3 is 0; unpowered: all off)
    const on = powered(ic), t = now(), clk = level(ic.clk), lat = level(ic.lat);
    if (!on) { if (ic.was.on) ic.mfs.reset(t); } else {
      if (ic.was.clk !== '1' && clk === '1') ic.mfs.clock(level(ic.data) === '1');
      if (ic.was.lat !== '1' && lat === '1') ic.mfs.latch(t);
      ic.mfs.buzzer.edge(level(ic.bz) === '0' ? '1' : '0', t);
    }
    ic.was = { on, clk, lat };
    return true;
  }
  if (ic.buzzer) {   // (its + read while its − is at 0; else silent)
    const on = level(ic.ref) === '0';
    if (!on) { if (ic.was) ic.buzzer.stop(now()); } else ic.buzzer.edge(level(ic.sig) === '1' ? '1' : '0', now());
    ic.was = on;
    return true;
  }
  if (ic.dht) {   // (its DATA released while unpowered; its answer's steps at its wake-ups)
    const t = now();
    if (!powered(ic)) { if (ic.was) ic.dht.reset(); drive(ic.drv, 'Z'); ic.was = false; return true; }
    if (!ic.was) { ic.dht.powerOn(t); ic.was = true; }
    const w = ic.dht.wake(t);
    if (w.drive) drive(ic.drv, w.drive);
    if (w.next != null) wake(w.next);
    const at = ic.dht.line(level(ic.data), t);
    if (at != null) wake(at);
    return true;
  }
  if (ic.pir) {   // (its OUT open while unpowered; its input and its wake-ups stepping it)
    if (!powered(ic)) { if (ic.was) ic.pir.reset(); drive(ic.out, 'Z'); ic.was = false; return true; }
    ic.was = true;
    const r = ic.pir.step(now(), input(0));
    drive(ic.out, r.out);
    if (r.next != null) wake(r.next);
    return true;
  }
  if (ic.sonar) {   // (its echo low while powered, its trigger's fall a measure, its wake-ups the echo's start and end)
    const on = powered(ic), t = now();
    if (!on) { if (ic.was) ic.sonar.reset(); drive(ic.echo, 'Z'); ic.was = false; return true; }
    if (!ic.was) drive(ic.echo, '0');
    ic.was = true;
    const w = ic.sonar.wake(t);
    if (w.echo) drive(ic.echo, w.echo);
    if (w.echo && w.next != null) wake(w.next);
    const at = ic.sonar.trig(level(ic.trig) === '1' ? '1' : '0', t);
    if (at != null) wake(at);
    return true;
  }
  if (ic.lm75) {   // (its registers and its bus reset while unpowered; SDA's and OS's drivers)
    const on = powered(ic);
    if (!on) { if (ic.was) { ic.lm75.reset(); ic.bus.reset(); } drive(ic.sdaDrv, 'Z'); drive(ic.osDrv, 'Z'); }
    else { drive(ic.sdaDrv, ic.bus.feed(level(ic.scl), level(ic.sda)) ? '0' : 'Z'); drive(ic.osDrv, ic.lm75.osLow() ? '0' : 'Z'); }
    ic.was = on;
    return true;
  }
  return false;
}

/** The devices as the simulation's API shows them. now() (ns); evaluate(ic) and update(): the simulation's. */
export function deviceViews(ics, { now, evaluate, update }) {
  let warners = null;
  return {
    /** each character LCD's display: { on, lines, cursor, blink } (#5330) */
    lcds: () => Object.fromEntries(ics.filter((x) => x.lcd).map((x) => [x.part.id, x.lcd.state()])),
    /** each graphic OLED's display: { on, lit, pages, rows } (#5336) */
    oleds: () => Object.fromEntries(ics.filter((x) => x.oled).map((x) => [x.part.id, x.oled.state()])),
    /** each servo's state now: { angle, target, width, period } (#5347), and what it said (once each) */
    servos: () => Object.fromEntries(ics.filter((x) => x.servo).map((x) => [x.part.id, x.servo.state(now())])),
    /** each part package's serial text displays (#6504): { part: { bit: { lines, received, errors } } } */
    serials: () => Object.fromEntries(ics.filter((x) => x.serial).map((x) => [x.part.id, Object.fromEntries(x.serial.map((s) => [s.name, s.rx.state()]))])),
    /** each Pmod DA2's DACs and Pmod AD1's ADCs (#5384): { code, pd, writes } and { code, samples } */
    pmods: () => Object.fromEntries(ics.filter((x) => x.da2 || x.ad1).map((x) => [x.part.id, (x.da2 ?? x.ad1).map((c) => c.state())])),
    // (those that can warn found once, #10520: read at each of a bench's windows)
    servoWarnings: () => (warners ??= ics.filter((x) => x.servo || x.buzzer || x.mfs || x.sonar || x.dht || x.stepper || x.sd?.card)).flatMap((x) => (x.servo || x.buzzer || x.mfs?.buzzer || x.sonar || x.dht || x.stepper || x.sd.card).warnings.map((w) => `${x.part.id}: ${w.text}`)),
    /** each buzzer's state now: { sounding, hz, how } (#5454) */
    /** each stepper motor's state: { steps, angle, coils } (#5476) */
    /** each SD card's state: { stage, written, last } (#5477) */
    sds: () => Object.fromEntries(ics.filter((x) => x.sd).map((x) => [x.part.id, x.sd.card.state()])),
    /** what an SD card did, as its HDL says it (#5477) */
    sdLog: (id) => ics.find((x) => x.sd && x.part.id === id)?.sd.card.log() ?? null,
    /** an SD card's block's bytes (#5477) */
    sdBlock: (id, n) => ics.find((x) => x.sd && x.part.id === id)?.sd.card.block(n) ?? null,
    steppers: () => Object.fromEntries(ics.filter((x) => x.stepper).map((x) => [x.part.id, x.stepper.state()])),
    buzzers: () => Object.fromEntries(ics.filter((x) => x.buzzer || x.mfs).map((x) => [x.part.id, (x.buzzer ?? x.mfs.buzzer).state(now())])),
    /** each shield's state (#6321): the Multi-function Shield's { digits (each [a…g, dp] on/off, seen with the eye's
     *  persistence), raw: { segments, select }, buzzer } */
    shields: () => Object.fromEntries(ics.filter((x) => x.mfs).map((x) => [x.part.id, x.mfs.state(now())])),
    /** each ultrasonic range sensor's state: { cm, measuring, echo (its last, µs) } (#5456) */
    /** each motion sensor's state: { moving, out, blind } (#5463) */
    pirs: () => Object.fromEntries(ics.filter((x) => x.pir).map((x) => [x.part.id, x.pir.state()])),
    /** each temperature and humidity sensor's state: { temp, hum, reads } (#5470) */
    dhts: () => Object.fromEntries(ics.filter((x) => x.dht).map((x) => [x.part.id, x.dht.state()])),
    sonars: () => Object.fromEntries(ics.filter((x) => x.sonar).map((x) => [x.part.id, x.sonar.state()])),
    /** a part's sensed value now (#5456: its `sense`'s `prop`) */
    sensed(id, prop) {
      const ic = ics.find((x) => x.part.id === id && x.def.sense?.some((s) => s.prop === prop));
      if (!ic) throw new Error(`${id} senses no ${prop} in the circuit`);
      return (ic.sonar ?? ic.dht)[prop];
    },
    /** a part's sensed value set now (#5456: a part's `sense`, its `prop`): an ultrasonic sensor's distance */
    setSensed(id, prop, v) {
      const ic = ics.find((x) => x.part.id === id && x.def.sense?.some((s) => s.prop === prop));
      if (!ic) throw new Error(`${id} senses no ${prop} in the circuit`);
      const s = ic.def.sense.find((x) => x.prop === prop), n = Number(v);
      if (!Number.isFinite(n) || n < s.min || n > s.max) throw new Error(`${id}'s ${prop}: from ${s.min} to ${s.max} ${s.unit}`);
      (ic.sonar ?? ic.dht)[prop] = onStep(n, s.step);
      update();
    },
    /** each temperature sensor's state: { temp, raw, conf, thyst, tos, os, pointer } (#5342) */
    sensors: () => Object.fromEntries(ics.filter((x) => x.lm75).map((x) => [x.part.id, x.lm75.state()])),
    /** a temperature sensor's temperature set now (°C): a conversion, its OS as it gives */
    setTemp(id, t) {
      const ic = ics.find((x) => x.lm75 && x.part.id === id);
      if (!ic) throw new Error(`${id} is not a temperature sensor of the circuit`);
      ic.lm75.setTemp(Number(t));
      evaluate(ic);
      update();
    },
  };
}
