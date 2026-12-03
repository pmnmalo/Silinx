// silinx-msp430 - the system registers a program writes first (#6648), their passwords checked: WDTCTL (both devices;
// the watchdog's counting is a later phase's), the FR2433's FRCTL0 (the FRAM's wait states) and SYSCFG0 (the FRAM's
// write protection, which the bus applies).
//
// WDTCTL (SLAU144 §10.3.1, SLAU445 §12.3.1): WDTPW reads 0x69 and must be written 0x5A in a word, else a PUC.
// FRCTL0 (SLAU445 §6.10.1): FRCTLPW reads 0x96; a word written with 0xA5 opens the register, with another a PUC; a
// wrong password written as a byte closes it with no PUC.
// SYSCFG0 (SLAU445 §1.16.2, reset 0x9603): FRWPPW reads 0x96; PFWP (bit 0) and DFWP (bit 1) change in a word written
// with 0xA5, another write is lost.

export function attachSystem(cpu) {
  const d = cpu.device, bus = cpu.bus;
  const hex = (a) => `0x${a.toString(16).toUpperCase().padStart(4, '0')}`;

  if (d.wdtctl !== null) {
    const reset = d.x ? 0x04 : 0x00;    // (WDTIS's reset 4 on the FR2433; WDTCTL 0x6900 on the G2553)
    const wdt = { low: reset };
    bus.attach(d.wdtctl, {
      read: () => 0x6900 | wdt.low,
      write: (v, mask) => {
        if (mask !== 0xffff || v >> 8 !== 0x5a) { cpu.requestReset(`WDTCTL written with a wrong password (${hex(v & mask)})`); return; }
        wdt.low = v & 0xf7;   // (WDTCNTCL clears the count and reads 0)
      },
      reset: () => { wdt.low = reset; },
    });
    cpu.wdt = wdt;
  }

  if (d.frctl0 !== null) {
    const fr = { open: false, low: 0 };
    bus.attach(d.frctl0, {
      read: () => 0x9600 | fr.low,
      write: (v, mask) => {
        if (mask === 0xffff) {
          if (v >> 8 !== 0xa5) { cpu.requestReset(`FRCTL0 written with a wrong password (${hex(v)})`); return; }
          fr.open = true;
          fr.low = v & 0x70;
        } else if (mask === 0xff00) fr.open = v >> 8 === 0xa5;
        else if (fr.open) fr.low = v & 0x70;
      },
      reset: () => { fr.open = false; fr.low = 0; },
    });
    cpu.frctl = fr;
  }

  if (d.syscfg0 !== null) {
    const sys = { low: 0x03 };
    const apply = () => { bus.protect.main = !!(sys.low & 1); bus.protect.info = !!(sys.low & 2); };
    bus.attach(d.syscfg0, {
      read: () => 0x9600 | sys.low,
      write: (v, mask) => {
        if (mask !== 0xffff || v >> 8 !== 0xa5) { bus.say('syscfg0', `SYSCFG0 written with no password (${hex(v & mask)}), lost`); return; }
        sys.low = v & 0x03;
        apply();
      },
      reset: () => { sys.low = 0x03; apply(); },
    });
  }
}
