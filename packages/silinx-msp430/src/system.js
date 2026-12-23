// silinx-msp430 - the system registers a program writes first (#6648), their passwords checked: the FR2433's FRCTL0 (the
// FRAM's wait states) and SYSCFG0 (the FRAM's write protection, which the bus applies). (WDTCTL's: wdt.js.)
//
// FRCTL0 (SLAU445 §6.10.1): FRCTLPW reads 0x96; a word written with 0xA5 opens the register, with another a PUC; a
// wrong password written as a byte closes it with no PUC.
// SYSCFG0 (SLAU445 §1.16.2, reset 0x9603): FRWPPW reads 0x96; PFWP (bit 0) and DFWP (bit 1) change in a word written
// with 0xA5, another write is lost.
//
// Not emulated, said once when a program uses them (Silinx's #5499): the FR2433's CRC16 module (its registers hold what is
// written, no checksum) and PMMCTL0's PMMREGOFF (LPM3.5, LPM4.5).

export function attachSystem(cpu) {
  const d = cpu.device, bus = cpu.bus;
  const hex = (a) => `0x${a.toString(16).toUpperCase().padStart(4, '0')}`;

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

  if (d.crc) {
    for (let a = d.crc; a < d.crc + 8; a += 2) {
      let r = 0;
      bus.attach(a, {
        read: () => r,
        write: (v, mask) => { r = (r & ~mask) | (v & mask); bus.say('crc', 'the CRC module (CRCDI, CRCINIRES) is not emulated: no checksum is computed'); },
        reset: () => { r = 0; },
      });
    }
  }
  if (d.pmmctl0) {
    let r = 0;
    bus.attach(d.pmmctl0, {
      read: () => r,
      write: (v, mask) => {
        r = (r & ~mask) | (v & mask);
        if (v & mask & 0x10) bus.say('lpmx5', 'LPM3.5 and LPM4.5 (PMMCTL0\'s PMMREGOFF) are not emulated: the device goes into LPM3 or LPM4');
      },
      reset: () => { r = 0; },
    });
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
