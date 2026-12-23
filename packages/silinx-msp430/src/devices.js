// silinx-msp430 - the two LaunchPads' devices (#6648): the MSP430G2553 of the MSP-EXP430G2ET (the MSP430 CPU, 16-bit
// addresses, SLAU144) and the MSP430FR2433 of the MSP-EXP430FR2433 (the CPUXv2 of the MSP430X, 20-bit addresses,
// SLAU445). Their memory maps and interrupt vectors are their data sheets' (SLAS735J table 8 and table 5; SLASE59F
// tables 6-23 and 6-2), their system registers' addresses the peripheral file maps'.

// the status register's bits (SLAU144 §3.2.3, SLAU445 §4.3.3)
export const C = 0x0001, Z = 0x0002, N = 0x0004, GIE = 0x0008, CPUOFF = 0x0010, OSCOFF = 0x0020, SCG0 = 0x0040,
  SCG1 = 0x0080, V = 0x0100;
/** The bits SR keeps (the rest read as 0). */
export const SR_MASK = 0x01ff;
/** The low-power modes by the SR's bits they set (LPM0..LPM4). */
export const LPM = [CPUOFF, CPUOFF | SCG0, CPUOFF | SCG1, CPUOFF | SCG0 | SCG1, CPUOFF | OSCOFF | SCG0 | SCG1];

export const RESET_VECTOR = 0xfffe;

/** The MSP430G2553 (MSP-EXP430G2ET's): 16 KB of flash, 512 B of RAM, the 256 B information memory. */
export const MSP430G2553 = {
  name: 'MSP430G2553',
  cpu: 'MSP430',
  x: false,
  // (an address range's kind: sfr, periph8, periph16 its registers; ram; flash, writable by its controller only;
  // vacant nothing. A fetch from the registers or from vacant memory resets the device: "PC out of range")
  regions: [
    { start: 0x0000, end: 0x000f, kind: 'sfr' },
    { start: 0x0010, end: 0x00ff, kind: 'periph8' },
    { start: 0x0100, end: 0x01ff, kind: 'periph16' },
    { start: 0x0200, end: 0x03ff, kind: 'ram' },
    { start: 0x1000, end: 0x10ff, kind: 'info', nvm: 'flash' },
    { start: 0xc000, end: 0xffff, kind: 'main', nvm: 'flash' },
  ],
  vectors: { start: 0xffc0, end: 0xffff },
  // the interrupt sources (SLAS735J table 5), by vector: their names, maskable or not (an NMI's own enable bits
  // gate it, not GIE)
  interrupts: {
    0xfffe: 'reset', 0xfffc: 'NMI, oscillator fault, flash access violation', 0xfffa: 'Timer1_A3 CCR0', 0xfff8: 'Timer1_A3 CCR1, CCR2, TAIFG',
    0xfff6: 'Comparator_A+', 0xfff4: 'watchdog interval timer', 0xfff2: 'Timer0_A3 CCR0', 0xfff0: 'Timer0_A3 CCR1, CCR2, TAIFG',
    0xffee: 'USCI_A0/USCI_B0 receive', 0xffec: 'USCI_A0/USCI_B0 transmit', 0xffea: 'ADC10', 0xffe6: 'port P2', 0xffe4: 'port P1',
  },
  nmiVectors: [0xfffc],
  // (SLAU144 §3.4: the SR is cleared on an interrupt's acceptance, SCG0 too)
  srKeptOnInterrupt: 0,
  // "If the reset vector contains 0FFFFh (the flash not programmed), the CPU goes into LPM4 at power-up" (SLAS735J)
  erasedResetVectorLpm4: true,
  // the watchdog's control register (SLAU144 §10.3: WDTPW 0x5A, reads 0x69, a wrong password a PUC)
  wdtctl: 0x0120,
  frctl0: null,
  syscfg0: null,
};

/** The MSP430FR2433 (MSP-EXP430FR2433's): 15.5 KB of FRAM, 4 KB of RAM, 512 B of information FRAM. */
export const MSP430FR2433 = {
  name: 'MSP430FR2433',
  cpu: 'MSP430X',
  x: true,
  regions: [
    { start: 0x00000, end: 0x00fff, kind: 'periph16' },
    { start: 0x01000, end: 0x017ff, kind: 'rom' },          // BSL1
    { start: 0x01800, end: 0x019ff, kind: 'info', nvm: 'fram' },
    { start: 0x02000, end: 0x02fff, kind: 'ram' },
    { start: 0x0c400, end: 0x0ffff, kind: 'main', nvm: 'fram' },
    { start: 0xffc00, end: 0xfffff, kind: 'rom' },          // BSL2
  ],
  vectors: { start: 0xff80, end: 0xffff },
  interrupts: {
    0xfffe: 'reset', 0xfffc: 'system NMI', 0xfffa: 'user NMI', 0xfff8: 'Timer0_A3 CCR0', 0xfff6: 'Timer0_A3 CCR1, CCR2, TA0IFG',
    0xfff4: 'Timer1_A3 CCR0', 0xfff2: 'Timer1_A3 CCR1, CCR2, TA1IFG', 0xfff0: 'Timer2_A2 CCR0', 0xffee: 'Timer2_A2 CCR1, TA2IFG',
    0xffec: 'Timer3_A2 CCR0', 0xffea: 'Timer3_A2 CCR1, TA3IFG', 0xffe8: 'RTC', 0xffe6: 'watchdog interval timer',
    0xffe4: 'eUSCI_A0', 0xffe2: 'eUSCI_A1', 0xffe0: 'eUSCI_B0', 0xffde: 'ADC', 0xffdc: 'port P1', 0xffda: 'port P2',
  },
  nmiVectors: [0xfffc, 0xfffa],
  // (SLAU445 §1.3.4: all bits of SR are cleared except SCG0)
  srKeptOnInterrupt: SCG0,
  erasedResetVectorLpm4: false,
  // (SLAU445 §1.9.2: on vacant memory the value 03FFFh is driven on the data bus)
  vacantRead: 0x3fff,
  wdtctl: 0x01cc,
  // FRCTL0 (SLAU445 §6.10.1: FRCTLPW 0xA5, reads 0x96; a word write of another password a PUC)
  frctl0: 0x01a0,
  // SYSCFG0 (SLAU445 §1.16.2, reset 0x9603: FRWPPW 0xA5, reads 0x96; DFWP bit 1, PFWP bit 0)
  syscfg0: 0x0160,
  // (not emulated, said: the CRC16 module's registers, 0x01C0 to 0x01C7, and PMMCTL0; SLASE59's peripheral file map)
  crc: 0x01c0,
  pmmctl0: 0x0120,
};

export const DEVICES = { MSP430G2553, MSP430FR2433 };

/** A device's description by its name (case ignored); throws on an unknown one. */
export function deviceByName(name) {
  const d = Object.values(DEVICES).find((v) => v.name.toLowerCase() === String(name).toLowerCase());
  if (!d) throw new Error(`no MSP430 device ${name}: ${Object.keys(DEVICES).join(', ')}`);
  return d;
}

/** The region holding an address, or null (vacant). */
export function regionOf(device, addr) {
  for (const r of device.regions) if (addr >= r.start && addr <= r.end) return r;
  return null;
}
