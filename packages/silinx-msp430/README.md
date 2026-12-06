# silinx-msp430

An MSP430 emulator in JavaScript, for the two TI LaunchPads Silinx teaches with: the **MSP-EXP430G2ET** and its
MSP430G2553 (the MSP430 CPU, 16-bit addresses) and the **MSP-EXP430FR2433** and its MSP430FR2433 (the MSP430X's
CPUXv2, 20-bit addresses). No dependency, the same in Node and in the browser. Silinx's own
([#6648](https://gh.ali360.cloudns.ch/pmnmalo/Silinx/issues/6648)), written from TI's user's guides (SLAU144 for the MSP430
CPU, SLAU445 for the CPUXv2) and the two devices' data sheets (SLAS735, SLASE59).

The core (phase 1 of #6648):

- every instruction and addressing mode of the MSP430 (register, indexed, symbolic, absolute, indirect,
  autoincrement, immediate, the constant generators), byte and word, the status bits as the guides give them;
- the MSP430X's extension word (20-bit data, its operands' bits 19:16, the repetitions of RPT and its ZC), its
  address instructions (MOVA, CMPA, ADDA, SUBA), CALLA, PUSHM, POPM, RRCM, RRAM, RLAM, RRUM;
- each instruction's MCLK cycles by the guides' tables (the two CPUs' differ);
- the interrupts: the vector table, the highest vector first, a maskable one with GIE, an NMI's always, the SR's
  bits cleared on acceptance (SCG0 kept by the CPUXv2), the MSP430X's PC bits 19:16 with the SR on the stack, RETI,
  the instruction after EINT before an interrupt;
- the low-power modes: the CPU off until an interrupt;
- the memory maps: the G2553's flash written by its flash controller only, the FR2433's FRAM written unless
  SYSCFG0's PFWP and DFWP protect it, its vacant memory read as 0x3FFF;
- the G2553's flash controller (#7362): FCTL1-FCTL3 with their password (KEYV's PUC), byte, word and block writes,
  segment and mass erases, LOCK and LOCKA (segment A's calibration constants), the timing generator (fFTG, the
  operations' times, BUSY and WAIT, the flash read as 0x3FFF meanwhile), the access violations (ACCVIFG, its NMI), EMEX;
- the resets: power-on, and a PUC on the PC out of range, an illegal instruction, a wrong password in WDTCTL or
  FRCTL0; the G2553 in LPM4 when its reset vector is erased;
- programs from Intel HEX and TI-TXT, and a small assembler (TI's and GNU's syntax).

The peripherals (phase 3), each a module that attaches its registers to the bus, and a counter of its clock's ticks
that costs nothing between its events:

- the clocks: the G2553's Basic Clock Module+ (the DCO, its calibration constants in segment A, the 32768 Hz crystal,
  the VLO, the dividers) and the FR2433's Clock System (the DCO locked by the FLL, REFO, XT1, the VLO); the low-power
  modes stop SMCLK (LPM3) and ACLK (LPM4); `cpu.clocks.freq('SMCLK')`, `cpu.clocks.seconds()`;
- the watchdog: running from a reset (a program that neither holds nor clears it is reset), its interval mode's
  interrupt;
- the ports: the pins' levels (outputs, inputs from outside, the pull-ups), the pin interrupts, PxSEL giving a pin to a
  peripheral as the data sheets' tables do, the FR2433's LOCKLPM5; `cpu.ports.setInput('P1.3', 0)`,
  `cpu.ports.onChange((pin, level) => …)`;
- Timer_A (two on the G2553, four on the FR2433): up, continuous and up/down modes, compare with the eight output modes
  on their pins (PWM), capture of a pin's edges, TAxIV;
- the UARTs (the G2553's USCI_A0, the FR2433's eUSCI_A0 and eUSCI_A1): their baud rates and frames on their pins,
  characters sent and received (`cpu.uarts[0].onTransmit((byte, { baud }) => …)`, `cpu.uarts[0].receive(byte)`); with
  UCSYNC an SPI master (`cpu.uarts[0].spi`);
- SPI and I²C (#7360): the G2553's USCI_B0 and the FR2433's eUSCI_B0 an SPI or an I²C master on their pins, the UARTs an
  SPI master: SPI's bytes shifted at UCBRx's rate in its four modes (UCCKPH, UCCKPL), MSB or LSB first, 7 or 8 bits;
  I²C's START, address, bytes, acknowledges, repeated START and STOP, open drain, the eUSCI's byte counter and automatic
  STOP; a device on the bus answers by its pins (a System's link's peripheral), or `cpu.usciB0.spi.onTransfer((byte) =>
  reply)`, `cpu.usciB0.i2c.attach(0x48, { start, write, read, stop })`;
- the ADC (the G2553's ADC10, the FR2433's ADC): a pin's voltage (`cpu.adc.setInput('P1.4', 1.65)`), the temperature
  sensor, the references;
- the G2553's Comparator_A+ (#7361): CA0..CA7 against each other or an internal reference (0.25 VCC, 0.5 VCC, the
  diode's), CAEX, CASHORT, CAF's filter, CAIFG and its interrupt, CAOUT on P1.3 or P1.7 and as Timer0_A3's CCI1B
  (`cpu.comparator.setInput('P1.1', 1.2)`, the ADC's voltages too, `cpu.comparator.out`);
- the FR2433's RTC counter and its 32-bit hardware multiplier, MPY32 (the one msp430-gcc's code for it calls, libmul_f5).

A System's node (phase 4a): `new Msp430Node({ device, image, crystal })`, its time in ps, `run(t1, inputEvents)` with
each input event `{ pin, t, value }` at its time and the pins' changes coming back in time order (the UARTs' frames bit
by bit on TXD, RXD's frames sampled into RXBUF; a change a peripheral's clock event makes stamped with the event's own
time, not the end of the instruction under way), its messages with their times; its pins named as Energia names them
(`P1_0`: a System's pin names have no dot), its `before` and `after` hooks around each instruction (a debugger's).
`crystal: false` is a G2553 whose LFXT1 has no crystal, as on the LaunchPad (ACLK from it stopped, OFIFG set again);
`parseElf(bytes)` loads a program from its ELF, as objcopy writes it.

Not yet: SPI's and I²C's slave modes.

```js
import { Msp430, assemble } from 'silinx-msp430';

const { bytes } = assemble(`
        .org 0xC000
start:  mov.w  #0x5A80, &0x0120   ; WDTCTL = WDTPW | WDTHOLD
        mov.w  #0x0400, SP
        mov.w  #10, R5
loop:   dec.w  R5
        jnz    loop
        bis.w  #0x10, SR          ; LPM0
        .org 0xFFFE
        .word  start
`, { x: false });
const cpu = new Msp430('MSP430G2553');
cpu.load(bytes);
cpu.run(1000);
console.log(cpu.r[5], cpu.cycles, cpu.sleeping);   // 0 41 true
```

Licence: MIT ([LICENSE](LICENSE)).
