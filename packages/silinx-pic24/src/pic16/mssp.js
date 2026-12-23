// silinx-pic24 - the PIC16F877A's MSSP as an I2C master (#5506, DS39582C section 9.4; SSPM 1000): SCL on RC3, SDA on RC4,
// open drain, SCL's period SSPADD + 1 instruction cycles. SSPCON2's events (SEN, RSEN, PEN, RCEN, ACKEN) and a byte written
// to SSPBUF, each a sequence of the baud rate generator's counts (TBRG, half that period), its end raising SSPIF; ACKSTAT,
// BF, R/W, S, P, WCOL, SSPOV; the clock held low by a slave waited for (section 9.4.7), the bus collisions (BCLIF).
// The devices on the bus are on the pins; the lines need pull-ups from outside, or a released line reads 0.
//
// Where the data sheet is silent: several events set at once are the first of SEN, RSEN, PEN, RCEN, ACKEN; the acknowledge's
// 1 found at 0 is a collision; an overrun byte (SSPOV) is lost, SSPBUF kept, as in slave mode (section 9.4.3, "Reception"); asleep, an
// event stops where it is; SCL and SDA made outputs in TRISC are the module's all the same (said).
//
// Not modelled: the SPI modes, the slave modes and the firmware controlled master (each said when a program turns it on:
// the pins stay ports); a start's generator cut short by another master's (figure 9-28); SMP and CKE.

const SCL = 'RC3', SDA = 'RC4', LINES = 0x18;
const WCOL = 0x80, SSPOV = 0x40, SSPEN = 0x20, I2C_MASTER = 0x08;                            // SSPCON
const ACKSTAT = 0x40, ACKDT = 0x20, ACKEN = 0x10, RCEN = 0x08, PEN = 0x04, RSEN = 0x02, SEN = 0x01, EVENTS = 0x1f;   // SSPCON2
const P = 0x10, S = 0x08, RW = 0x04, BF = 0x01;                                              // SSPSTAT
const SSPIF = 0x08, BCLIF = 0x08;                                                            // PIR1, PIR2
// what an event waits for: a count of the generator; SCL released, seen high, then a count
const COUNT = 0, HIGH = 1;

export class Mssp {
  constructor(mcu) {
    this.mcu = mcu;
    this.clear();
    mcu.register('SSPCON', { written: () => this.control() });
    mcu.register('SSPCON2', { written: (v, old) => this.events(v, old) });
    mcu.register('SSPBUF', { read: () => this.read(), written: (v, old) => this.write(v, old) });
    mcu.ports.onLevel(SCL, (level) => { if (level && this.waiting) { this.waiting = false; this.count(); } });
    mcu.ports.onLevel(SDA, (level) => this.sdaChanged(level));
  }

  clear() {
    this.on = false;         // (an I2C master, its pins the module's)
    this.steps = null;       // the event under way: a generator of what it waits for
    this.event = null;       // its next step's clock event, at the cycle `at`
    this.at = 0;
    this.half = 0;           // (half a cycle that the last count left: TBRG is a whole number of halves)
    this.waiting = false;    // SCL released, not high yet
    this.left = null;        // (asleep: the cycles left of the count)
  }

  put(name, bits, on) { const { cpu, regs } = this.mcu, a = regs[name]; cpu.mem[a] = on ? cpu.mem[a] | bits : cpu.mem[a] & ~bits; }
  raise() { this.mcu.cpu.setFlag(this.mcu.regs.PIR1, SSPIF); }
  say(text, key) { this.mcu.cpu.say('warning', text, `mssp-${key}`); }
  pull(pin) { this.mcu.ports.override(pin, 0); }
  release(pin) { this.mcu.ports.override(pin, null); }
  high(pin) { return this.mcu.ports.level(pin) === 1; }

  // ---- the registers
  control() {
    const c = this.mcu.get('SSPCON'), mode = c & 15, on = (c & (SSPEN | 15)) === (SSPEN | I2C_MASTER);
    if (c & SSPEN && !on) {
      const what = mode < 6 ? 'SPI' : mode === 6 || mode === 7 || mode > 13 ? 'an I2C slave' : mode === 11 ? 'a firmware controlled I2C master' : 'a reserved mode';
      this.say(`the MSSP as ${what} (SSPM ${mode.toString(2).padStart(4, '0')}) is not emulated: RC3, RC4 and RC5 stay ports`, what);
    }
    if (on === this.on) return;
    this.stop();
    this.on = false;   // (its lines let go are no stop on the bus)
    this.put('SSPSTAT', P | S | RW | BF, false);
    if (on) { this.release(SDA); this.release(SCL); } else for (const pin of [SDA, SCL]) this.mcu.ports.override(pin, undefined);
    this.on = on;
  }

  events(v, old) {
    if (!this.on) return;
    if (this.steps) {
      if ((v ^ old) & EVENTS) {
        this.say('SSPCON2\'s events written before the MSSP\'s last one ended (SSPIF): not taken', 'busy');
        const { cpu, regs } = this.mcu;
        cpu.mem[regs.SSPCON2] = (v & ~EVENTS) | (old & EVENTS);
      }
      return;
    }
    const bit = [SEN, RSEN, PEN, RCEN, ACKEN].find((b) => v & b);
    if (!bit) return;
    this.put('SSPCON2', EVENTS & ~bit, false);
    this.begin({ [SEN]: () => this.start(), [RSEN]: () => this.restart(), [PEN]: () => this.stopBit(), [RCEN]: () => this.receive(), [ACKEN]: () => this.acknowledge() }[bit]());
  }

  write(v, old) {
    if (!this.on) return;
    if (this.steps) {
      this.mcu.cpu.mem[this.mcu.regs.SSPBUF] = old;
      this.put('SSPCON', WCOL, true);
      this.say('SSPBUF written before the MSSP\'s last event ended (SSPIF): not sent (WCOL)', 'wcol');
      return;
    }
    this.put('SSPSTAT', BF | RW, true);
    this.begin(this.transmit(v));
  }

  // (a byte received read; one being sent keeps BF)
  read() { if (!(this.mcu.get('SSPSTAT') & RW)) this.put('SSPSTAT', BF, false); return undefined; }

  // ---- an event's steps
  begin(steps) {
    if ((this.mcu.get('TRISC') & LINES) !== LINES) this.say('RC3 (SCL) and RC4 (SDA) must be inputs in TRISC for the MSSP\'s I2C', 'tris');
    this.steps = steps;
    this.half = 0;
    this.next();
  }
  next() {
    const { done, value } = this.steps.next();
    if (done) { this.steps = null; this.raise(); return; }
    if (this.steps === null) return;
    if (value === HIGH) {
      this.release(SCL);
      if (!this.high(SCL)) { this.waiting = true; return; }
    }
    this.count();
  }
  /** TBRG: (SSPADD's low 7 bits + 1) / 2 cycles. */
  count() {
    const halves = (this.mcu.get('SSPADD') & 0x7f) + 1 + this.half;
    this.half = halves & 1;
    this.wait(halves >> 1);
  }
  wait(cycles) {
    if (this.mcu.cpu.sleeping) { this.left = cycles; return; }
    this.at = this.mcu.cpu.now + cycles;
    this.event = this.mcu.schedule(this.at, () => { this.event = null; this.next(); });
  }

  /** The bus lost to another (section 9.4.17), or a line with no pull-up: idle, the lines released. */
  collision(what) {
    this.say(`an I2C bus collision (BCLIF): ${what}; is each line pulled up?`, 'collision');
    this.put('SSPCON2', EVENTS, false);
    this.put('SSPSTAT', RW | BF, false);
    this.release(SDA);
    this.release(SCL);
    this.mcu.cpu.setFlag(this.mcu.regs.PIR2, BCLIF);
  }
  // (a collision ends the event with no SSPIF: its generator waits for ever, dropped)
  * lost(what) { this.collision(what); this.steps = null; yield COUNT; }

  * start() {
    if (!this.high(SDA) || !this.high(SCL)) yield* this.lost(`${this.high(SDA) ? 'SCL' : 'SDA'} at 0 at a start`);
    yield COUNT;
    if (!this.high(SCL)) yield* this.lost('SCL at 0 in a start');
    this.pull(SDA);
    yield COUNT;
    this.pull(SCL);
    this.put('SSPCON2', SEN, false);
  }

  * restart() {
    this.pull(SCL);
    this.release(SDA);
    yield COUNT;
    yield HIGH;
    if (!this.high(SDA) || !this.high(SCL)) yield* this.lost(`${this.high(SDA) ? 'SCL' : 'SDA'} at 0 in a repeated start`);
    this.pull(SDA);
    yield COUNT;
    this.pull(SCL);
    this.put('SSPCON2', RSEN, false);
  }

  * stopBit() {
    this.pull(SDA);
    yield COUNT;
    yield HIGH;
    if (!this.high(SCL)) yield* this.lost('SCL at 0 in a stop');
    this.release(SDA);
    yield COUNT;
    if (!this.high(SDA)) yield* this.lost('SDA at 0 after a stop');
    this.put('SSPCON2', PEN, false);
  }

  // one clock, SCL low then high, SDA the bit's (1: released): the level read as SCL falls
  * clock(bit) {
    this.pull(SCL);
    if (bit) this.release(SDA); else this.pull(SDA);
    yield COUNT;
    yield HIGH;
    const level = this.high(SDA) ? 1 : 0;
    this.pull(SCL);
    return level;
  }

  * transmit(v) {
    for (let i = 7; i >= 0; i--) {
      const bit = (v >> i) & 1;
      if ((yield* this.clock(bit)) !== bit) yield* this.lost('SDA at 0 while the MSSP sends a 1');
    }
    this.put('SSPSTAT', BF, false);
    this.put('SSPCON2', ACKSTAT, (yield* this.clock(1)) === 1);
    this.put('SSPSTAT', RW, false);
  }

  * receive() {
    let v = 0;
    for (let i = 0; i < 8; i++) v = v << 1 | (yield* this.clock(1));
    this.put('SSPCON2', RCEN, false);
    if (this.mcu.get('SSPSTAT') & BF) {
      this.put('SSPCON', SSPOV, true);
      this.say('the MSSP received a byte with the last one unread in SSPBUF: it is lost (SSPOV)', 'sspov');
    } else {
      this.mcu.cpu.mem[this.mcu.regs.SSPBUF] = v;
      this.put('SSPSTAT', BF, true);
    }
  }

  * acknowledge() {
    const bit = this.mcu.get('SSPCON2') & ACKDT ? 1 : 0;
    if ((yield* this.clock(bit)) !== bit) yield* this.lost('SDA at 0 while the MSSP does not acknowledge');
    this.put('SSPCON2', ACKEN, false);
  }

  // SDA changed with SCL high: a start or a stop on the bus; another master's raises SSPIF too
  sdaChanged(level) {
    // (SSPCON's too: a reset has cleared it when the lines are let go)
    if (!this.on || !(this.mcu.get('SSPCON') & SSPEN) || !this.high(SCL)) return;
    this.put('SSPSTAT', level ? P : S, true);
    this.put('SSPSTAT', level ? S : P, false);
    if (!this.steps) this.raise();
  }

  stop() {
    this.mcu.cancel(this.event);
    this.event = this.steps = this.left = null;
    this.waiting = false;
    this.put('SSPCON2', EVENTS, false);
  }

  sleep() {
    if (!this.event) return;
    this.mcu.cancel(this.event);
    this.event = null;
    this.left = this.at - this.mcu.cpu.now;
  }
  wake() { const { left } = this; this.left = null; if (left !== null) this.wait(left); }

  reset() {
    this.mcu.cancel(this.event);
    this.clear();
    for (const pin of [SDA, SCL]) this.mcu.ports.override(pin, undefined);
  }
}
