// silinx-pic24 - the PIC18FXX2's CCP modules (#5506, DS39564C section 14): CCP1 on RC2, CCP2 on RC1 or RB3 (the configuration's
// CCP2MX), each a capture, a compare or a PWM. The captures and the compares are on Timer1 or Timer3, as T3CON's T3CCP2 and
// T3CCP1 choose; the PWM on Timer2.
//
// Capture: the timer's count into CCPRx at the pin's falling edge, rising one, or every 4th or 16th rising one. Compare: when
// the timer gets to CCPRx, the output set, cleared or toggled, or none; or the special event, which takes the timer back to 0
// at its next count, with no overflow's flag (a period of CCPRx + 1 counts), CCP2's starting an A/D conversion too when the
// converter is on. PWM: at each match of Timer2 with PR2 the duty cycle is latched (CCPRxL and DCxB1:DCxB0, 10 bits) and the
// output set, cleared when Timer2 with its two bits more gets to the duty: in quarters of an instruction cycle, each edge told
// at its own time; a duty of 0 never sets it, one longer than the period never clears it. The output takes the place of the
// port's latch: the pin shows it when TRIS makes it an output.
//
// Where the data sheet differs from itself: section 11.4 has CCP1's special event start a conversion, sections 14.4.4 and 17.5
// CCP2's alone: CCP2's. Where it is silent: a compare matches once until its timer's count or CCPRx changes otherwise,
// and never while its timer is stopped.
//
// Not modelled: the false capture that a change of mode may cause (section 14.3.3).

const FLAGS = { 1: ['PIR1', 0x04], 2: ['PIR2', 0x01] };
const T3CCP2 = 0x40, T3CCP1 = 0x08, ADON = 0x01, GO = 0x04;
const SPECIAL = 11;
// the capture modes' edge and how many of them (register 14-1)
const CAPTURES = { 4: [0, 1], 5: [1, 1], 6: [1, 4], 7: [1, 16] };

class Ccp {
  constructor(mcu, { n, pin }) {
    Object.assign(this, { mcu, n, pin, port: `TRIS${pin[1]}`, tris: 1 << pin[2] });
    this.clear();
    mcu.register(`CCP${n}CON`, { written: (v, old) => this.control(v & 15, old & 15) });
    mcu.register(`CCPR${n}L`, { written: () => this.compared() });
    // (read-only in PWM mode, section 14.5.2)
    mcu.register(`CCPR${n}H`, { written: (v, old) => { if (this.pwm) mcu.cpu.mem[mcu.regs[`CCPR${n}H`]] = old; else this.compared(); } });
    mcu.ports.onInput(pin, (level) => this.edge(level));
    mcu.timer2.onMatch(() => this.period());
    mcu.timer2.onChange(() => this.followPwm());
    for (const t of [mcu.timer1, mcu.timer3]) t.onChange((again) => { if (t === this.timer) { if (again) this.matched = false; this.follow(); } });
  }

  clear() {
    this.mode = 0;
    this.output = 0;       // the output latch: 0 when CCPxCON is cleared
    this.edges = 0;        // the capture prescaler's count
    this.matched = false;  // the compare's match done, until its timer counts again from 0
    this.due = null;       // the compare's match to come
    this.duty = 0;         // the PWM's duty cycle latched, 10 bits
    this.fall = null;      // the PWM's output's end: { event, at (the cycle, with its quarters) }
    this.checked = false;
  }

  get pwm() { return this.mode >= 12; }
  get comparing() { return this.mode === 2 || (this.mode >= 8 && this.mode <= SPECIAL); }
  get drives() { return this.pwm || this.mode === 2 || this.mode === 8 || this.mode === 9; }
  get timer() {
    const c = this.mcu.get('T3CON');
    return c & T3CCP2 || (this.n === 2 && c & T3CCP1) ? this.mcu.timer3 : this.mcu.timer1;
  }
  get value() { return (this.mcu.get(`CCPR${this.n}H`) << 8) | this.mcu.get(`CCPR${this.n}L`); }
  flag() { const [reg, bit] = FLAGS[this.n]; this.mcu.cpu.setFlag(this.mcu.regs[reg], bit); }

  control(mode, old) {
    const { mcu, n } = this;
    if (mode === 1 || mode === 3) mcu.cpu.say('warning', `CCP${n}CON's CCP${n}M ${mode.toString(2).padStart(4, '0')} is reserved: the module does nothing`, `ccp${n}-reserved`);
    if (mode === old && mode === this.mode) return;
    if (this.pwm && mode >= 12) { this.mode = mode; return; }
    const { output } = this, captured = mode in CAPTURES && this.mode in CAPTURES ? this.edges : 0;
    this.stop();
    this.clear();
    Object.assign(this, { mode, edges: captured });
    // (0 from CCPxCON cleared, or the first period's; a compare's initial level, or the toggle's as it was)
    this.output = mode === 9 ? 1 : mode === 2 ? output : 0;
    mcu.ports.latch(this.pin, this.drives ? this.output : undefined);
    this.follow();
  }

  // ---- the capture (section 14.3)
  edge(level) {
    const capture = CAPTURES[this.mode];
    if (!capture || level !== capture[0] || ++this.edges < capture[1]) return;
    this.edges = 0;
    const { mem } = this.mcu.cpu, { regs } = this.mcu, { value } = this.timer;
    mem[regs[`CCPR${this.n}H`]] = value >> 8;
    mem[regs[`CCPR${this.n}L`]] = value & 0xff;
    this.flag();
  }

  // ---- the compare (section 14.4)
  compared() { this.matched = false; this.follow(); }

  /** The timer's count from now on: when it gets to CCPRx. */
  follow() {
    this.mcu.cancel(this.due);
    this.due = null;
    if (!this.comparing || this.matched || !this.timer.on) return;
    const { counter, value: count } = this.timer;
    if (count === this.value) { this.match(); return; }
    const left = counter.left(this.value);
    if (left !== null) this.due = this.mcu.schedule(this.mcu.cpu.now + left, () => { this.due = null; this.match(); });
  }

  match() {
    const { mcu, mode } = this;
    this.matched = true;
    this.flag();
    if (this.drives) this.set(mode === 2 ? 1 - this.output : mode === 8 ? 1 : 0);
    if (mode !== SPECIAL) return;
    this.timer.clearNext();
    if (this.n !== 2) return;
    const { cpu } = mcu, a = mcu.regs.ADCON0, old = cpu.mem[a];
    if ((old & (ADON | GO)) === ADON) { cpu.mem[a] = old | GO; mcu.adc.control(old | GO, old); }
  }

  // ---- the PWM (section 14.5)
  /** Timer2's match: a new period. */
  period() {
    if (!this.pwm) return;
    const { mcu, n } = this, high = mcu.get(`CCPR${n}L`);
    if (this.fall) this.end();   // (due within the cycle before)
    this.duty = high << 2 | (mcu.get(`CCP${n}CON`) >> 4 & 3);
    mcu.cpu.mem[mcu.regs[`CCPR${n}H`]] = high;
    if (!this.checked && mcu.get(this.port) & this.tris) mcu.cpu.say('warning', `CCP${n}'s PWM runs with ${this.pin} an input in ${this.port}: the pin does not show it`, `ccp${n}-tris`);
    this.checked = true;
    this.set(this.duty ? 1 : 0);
    this.followPwm();
  }

  /** Timer2's count from now on: when it gets to the duty. */
  followPwm() {
    if (this.fall && this.fall.at <= this.mcu.cpu.now) this.end();
    this.cancelFall();
    if (!this.pwm || !this.output) return;
    const left = this.mcu.timer2.counter.left(this.duty / 4);
    if (left === null) return;
    const at = this.mcu.cpu.now + left;
    this.fall = { at, event: this.mcu.schedule(Math.ceil(at), () => this.end()) };
  }

  end() { const { at } = this.fall; this.cancelFall(); this.set(0, at); }
  set(value, at = this.mcu.cpu.now) { this.output = value; this.mcu.ports.latch(this.pin, value, this.mcu.timeAt(at)); }
  cancelFall() { if (this.fall) this.mcu.cancel(this.fall.event); this.fall = null; }

  stop() { this.cancelFall(); this.mcu.cancel(this.due); this.due = null; }
  reset() { this.stop(); this.clear(); this.mcu.ports.latch(this.pin, undefined); }
}

/** The device's two, CCP2 on the configuration's pin. */
export const createCcps = (mcu) => mcu.device.ccps.map((m) => new Ccp(mcu, m.n === 2 ? { ...m, pin: mcu.cpu.config.ccp2Pin } : m));
