# silinx-pic24

A PIC24F emulator in JavaScript: Microchip's PIC24FJ1024GB610, its core and its peripherals, on the Explorer 16/32
board, with no dependency, the same in Node and in the browser. No open emulator of the 16-bit PIC24 or dsPIC
existed (gpsim and picsim are 8-bit only), so Silinx, the IDE that uses it, has its own, as avr8js is the AVR's
([#5480](https://github.com/pmnmalo/Silinx/issues/5480), part of the roadmap
[#5479](https://github.com/pmnmalo/Silinx/issues/5479): the design is in [docs/SPECIFICATION.md](../../docs/SPECIFICATION.md),
"The PIC24").

The core:

- the 24-bit instruction words and the PIC24F's instruction set (no DSP engine, no DO), their cycles at
  Fcy = Fosc / 2, branches, skips, the RAW stalls, the program space reads' extra cycles included;
- W0–W15 (W15 the stack pointer, SPLIM its limit), the status register's flags, the addressing modes (register
  direct and indirect, pre/post increment and decrement, register offset, literal offset, file register,
  literal), byte and word operations;
- the program memory (the table reads and writes, the EDS window and its program space visibility), the data
  memory and the SFRs as a bus that peripherals attach to;
- REPEAT, the iterative divides, the multiplies;
- the interrupt controller: the vector table, the priorities and the CPU's IPL, nesting, RETFIE, the traps;
- the resets an illegal instruction or an uninitialized W register as a pointer cause.

The device and its peripherals (since 0.2.0, [#5481](https://github.com/pmnmalo/Silinx/issues/5481)):

- the oscillator (FRC, the 8 MHz primary, SOSC, LPRC, the PLL, the clock switch), the watchdog, RCON's resets;
- the I/O ports with the interrupt-on-change, PPS (the remappable pins), the external interrupts INT0–INT4;
- Timer1 to Timer5 (Timer2 / 3 and Timer4 / 5 as 32-bit timers, the SOSC and LPRC clocks, Timer3's A/D trigger);
- the UARTs, the SPI and I²C masters, the PMP (master modes), the 10/12-bit A/D converter with its scan;
- the MCCP and SCCP modules (since 0.3.0, [#5529](https://github.com/pmnmalo/Silinx/issues/5529)): their timers, output compare,
  PWM on the pins (dual edge, buffered) and input capture; the input capture and output compare modules with
  dedicated timers, IC1–6 and OC1–6 (compare, edge-aligned PWM, synchronised to a timer).

The Explorer 16/32 board around it (`Explorer1632`): the LEDs D3–D10, the buttons S3–S6, the potentiometer R6 and
the TC1047A temperature sensor, the USB-UART, the 16x2 character LCD on the PMP, the 25LC256 EEPROM on SPI (its CS on
RG0, with the PIM's jumpers as they come). Its pins are read from the board's schematic (revision 6.3) and the PIM's
information sheet (DS50002423A): `EXPLORER_1632` (its parts', its mikroBUS sockets'), `PIM_PINS` (the device's pin on
each of the PIM's 100).

The SPI and I²C masters' words and events are waveforms on their pins (#6074): SPI's SCK and SDO on the pins PPS
maps them to, at its rate and mode, SDI read at its sampling edges; I²C's SCL and SDA on the module's own pins, open
drain, its acknowledges and a read's bits read on SDA when no device of the board answers (a System link's peripheral).

Left out: center-aligned PWM, dead time, auto-shutdown, the Faults and the cascaded 32-bit IC / OC; the PMP's pins'
waveforms (a transaction); SPI's and I²C's slave modes, I²C's clock stretching; USB, the RTCC, the CRC, the comparators, the CTMU, DMA and the
cryptographic engine; the timers' external clocks and gated mode.

Three things that surprise a first program, as on the real device:

- RD6 and RD7 (the buttons S3 and S6) and RA6 and RA7 (the LEDs D9 and D10, S5) are analog at reset: they read 0
  until the program clears their bits in ANSD and ANSA (`ANSD = 0; ANSA = 0;` or `_ANSD6 = 0`…);
- the watchdog is on when the configuration words are erased (FWDT's FWDTEN 11): a program without
  `#pragma config FWDTEN = OFF` (or `CLRWDT` in its loop) resets after about two minutes (the erased FWPSA and
  WDTPS: 128 x 32,768 periods of the 31 kHz LPRC).
- the JTAG port is on when the configuration words are erased (FICD's JTAGEN 1): it takes RA0, RA1, RA4 and RA5
  (TMS, TCK, TDI, TDO; the LEDs D3, D4, D7 and D8), which a program without `#pragma config JTAGEN = OFF` (or
  `config __FICD, JTAGEN_OFF`) cannot drive; the emulator says so once a pin.

Its references are Microchip's "16-bit MCU and DSC Programmer's Reference Manual" (DS70000157) and the
PIC24FJ1024GA610/GB610 family's data sheet (DS30010074), MPLAB X's simulator its oracle
([#5483](https://github.com/pmnmalo/Silinx/issues/5483)).

```js
import { CPU } from 'silinx-pic24';

const cpu = new CPU(programWords);   // the program memory's 24-bit words, index = address / 2
cpu.step();                          // one instruction: its cycles
cpu.run(1000);                       // 1000 instruction cycles
cpu.writeHooks[0x02c4] = (value, old, addr, mask) => false;   // a peripheral's SFR
```

As a node of a Silinx System, loaded from XC16's `.hex` (its configuration words give the oscillator, so Fcy):

```js
import { Pic24Node } from 'silinx-pic24';

const node = new Pic24Node({ hex });                            // XC16's Intel HEX
const { outputs } = node.run(1e9, [{ t: 5e8, pin: 'RD6', value: 0 }]);   // to 1 ms (ps), an input at 0.5 ms
```

Its shape is avr8js's: `cpu.cycles` counts the instruction cycles, `cpu.readHooks` and `cpu.writeHooks` are the
SFRs' hooks, `cpu.addClockEvent(fn, cycles)` a peripheral's timing, `cpu.raise(irq)` its interrupt request.

It has its own assembler (#5930, #5931), so a program needs no XC16: `assembleProgram(source, { file })` reads xc16-as's
syntax (`.include "p24FJ1024GB610.inc"`, `.global __reset`, `.text`, `.bss` with `.space`, `.equ`, `.word` / `.pword`,
`config __FWDT, FWDTEN_OFF`, the device's registers and bits by name, `tblpage()` / `tbloffset()` / `handle()`) and links it
as XC16's linker places it with the device's linker script (the reset vector, the vector table's handlers to 0x0FE, then
from 0x100 `handle()`'s jump table, the linker's `__DefaultInterrupt` unless the program has its own, the code; the data
sections near ones first, then the largest first; the configuration words), XC16's words word for word (#7895): `{ hex, words, labels, config, errors, warnings }`, its errors and warnings by file and line.
The names are XC16's (#6025): a register is also `_NAME`, its linker script's; and 27 names that XC16's .inc gives a
register's bit field as well as the register (`DSRPAG`, `DSWPAG`, `TBLPAG`, `DISICNT`, the SPI buffers, `NVMADR`…) are that
field's position, as xc16-as reads them (`mov w0, DSRPAG` writes W0), each use warned of: the register is `_DSRPAG`.

```js
import { assembleProgram, Pic24Node } from 'silinx-pic24';

const { hex, errors } = assembleProgram(source, { file: 'blink.s' });
const node = new Pic24Node({ hex });
```

## The dsPIC33's core

`silinx-pic24/dspic` ([#5506](https://github.com/pmnmalo/Silinx/issues/5506)) is the PIC24's core with the dsPIC33's DSP
engine: an entry of its own, that the PIC24's does not load. `createMu810(parseMu810Hex(text))` is the dsPIC33EP512MU810: its memory
map, clock and PLL, ports, pin select, timers, UARTs, external interrupts, watchdog, A/D converters, output compares, input captures, the SPI
and I2C masters and the parallel port (master modes); its other peripherals are not emulated yet, and said when a program turns one on.
`DspicNode({ hex })` runs a program as `Pic24Node` does, and `DspicExplorer1632(node.device)` is the Explorer 16/32 with the MA330025-1 PIM.

```js
import { DspCPU, dspAssemble } from 'silinx-pic24/dspic';

const { words } = dspAssemble(['clr A, [w8]+=2, w4, [w10]+=2, w5', 'repeat #15', 'mac w4*w5, A, [w8]+=2, w4, [w10]+=2, w5', 'sac.r A, w0']);
const cpu = new DspCPU(words, { ySpace: [0x1800, 0x1fff] });   // (the Y data space; none given: no check)
```

- the two 40-bit accumulators, in their SFRs: MAC, MSC, MPY, MPY.N, the squares, ED, EDAC, CLR, MOVSAC with their X and Y
  prefetches and write-back; ADD, SUB, NEG, LAC, SAC, SAC.R, SFTAC; MUL.xx to an accumulator; DIVF; BRA OA, OB, SA, SB;
- fractions or integers, signed, unsigned or mixed (by the register); the saturation to 1.31 or 9.31, a data write's to 1.15; both roundings;
  SR's overflow and saturation flags; the arithmetic error traps, each with its cause in INTCON1;
- DO in hardware, four loops deep, EDT; modulo addressing in X and Y; bit-reversed addressing;
- `dspAssemble`: the PIC24's assembler with these instructions, xc16-as's words for them.

Its encodings are checked against xc16-as; its arithmetic against the Programmer's Reference Manual's worked
examples (DS70000157) and a reference written in its tests from its description; and against MPLAB X's simulator
(`test/fixtures/dspic33-mplab/` in Silinx's repository, with what differs), not a device.
The dsPIC33E's own instructions (CALL.L, GOTO.L, CPBxx, MOVPAG, MULW, REPEAT's 15 bits and its Wn), the stack frame's SFA and its cycles are
there too.

## The mid-range PIC

`silinx-pic24/pic16` ([#5506](https://github.com/pmnmalo/Silinx/issues/5506)) is Microchip's 8-bit mid-range
family, 14-bit instruction words, as the PIC16F877A has it: an entry of its own, that loads nothing of the PIC24's.

```js
import { Pic16f877a, parseHex } from 'silinx-pic24/pic16';

const { program, config, warnings } = parseHex(hex);
const pic = new Pic16f877a({ program, config, fosc: 4e6 });
pic.ports.onChange((pin, value, t) => console.log(pin, value, t));   // what it drives (null: nothing), t in ps
pic.ports.setInput('RB0', 1);
pic.runTo(1e9);                      // 1 ms
```

- the 35 instructions, their flags and cycles; the four banks and INDF; PCL and PCLATH; the 8-level circular stack
  (a ninth address and a return from an empty one are said, which the device does not tell);
- the special function registers' reset values and read-only bits, the power-on, brown-out, MCLR and watchdog resets;
- the interrupts' logic and latency (3 cycles from the flag), Sleep and the wake-up from it;
- the `.hex`: the program, the ID locations, the configuration word, the data EEPROM's bytes;
- the ports with their TRIS, the analog pins (they read as 0), RA4's open drain, PORTB's pull-ups, RB0/INT and the PORTB
  change interrupt;
- Timer0, Timer1 and Timer2 with their prescalers, postscaler and interrupts, Timer0 and Timer1 on an external clock too;
- the USART's asynchronous mode on RC6 and RC7: the baud rate generator, 8 or 9 bits, the two-word receive FIFO, the
  framing and overrun errors, the address detect;
- the A/D converter: its eight channels, its references, its clocks, Sleep (`adc.setAnalog('RA0', 2.5)` gives a pin its
  voltage); a conversion too soon after its channel was selected, or too fast a clock, is said;
- the CCP modules as PWMs on RC2 and RC1: Timer2's period, the 10-bit duty cycle, its edges to the quarter of a cycle;
- the MSSP as an I2C master on RC3 and RC4, its waveforms: starts, stops, bytes, acknowledges, a slave's clock stretching,
  the bus collisions (the lines need pull-ups from outside);
- the watchdog, its time-out the data sheet's typical one (18 ms; 7 to 33 ms on a real device).

`Pic16Node` is the device for a scheduler: `run(t1, [{ pin, t, value }])` gives back the outputs' changes, each with its
time, and `messages()` what it had to say.

`Picdem2Plus` is Microchip's PICDEM 2 Plus around it, the older board (©2002, a header for each port), from its user's guide (DS51275B): `new Picdem2Plus(node.mcu)` gives
its LEDs (`leds()`), its buttons (`press('S2')`, `release('S2')`; S1 is the reset), its potentiometer (`setPotentiometer(0.3)`), its 16x2 LCD on four data lines
(`lcd.lines()`) and Timer1's 32.768 kHz crystal. The LCD has its data on RD0 to RD3, E on RA1, R/W on RA2 and RS
on RA3. Those three are analog inputs after a reset and read as 0 until ADCON1 makes them digital (0x06, or 0x0E with RA0
left analog): before that a `BSF` or `BCF` of PORTA clears the other two. The newer board (connectors J3 and J4), with its
LCD on RD0 to RD7: `new Picdem2Plus(node.mcu, { lcd: PICDEM_2_PLUS.newerLcd })`.

`Pic16Cpu` is the core alone: with it the peripherals' registers only keep what is written to them.

The PIC16F627A, PIC16F628A and PIC16F648A too, from their data sheet (DS40044G), checked against that only:

```js
import { Pic16Node, device } from 'silinx-pic24/pic16';
const node = new Pic16Node({ device: device.PIC16F628A, hex });   // (or Pic16Mcu, Pic16Cpu; parseHex(hex, device.PIC16F628A))
```

- modelled: their ports as the configuration word leaves them (RA5 an input or MCLR, RA6 and RA7 the oscillator's), the
  timers, CCP1's PWM (RB3), the USART's asynchronous mode (RB1, RB2), the two comparators and their reference, the data
  EEPROM (a write 4 ms, its typical time), the internal oscillator at 4 MHz and 48 kHz, the watchdog, Sleep;
- not modelled: capture and compare, the USART's synchronous modes, the reference's voltage on RA2 for who is outside, the
  comparators' response time, MCLR held (its fall is one reset), the clock out on RA6.

And the PIC16F88 (`device.PIC16F88`), from its data sheet (DS30487D), checked against that only:

- modelled: its ports (seven analog pins by ANSEL, RA5 to RA7 by the configuration word), the timers, CCP1's PWM on RB0 or, by CCPMX,
  RB3, the USART's asynchronous mode (RB5, RB2), the A/D converter and its references, the two comparators and their
  reference, the data EEPROM, the internal oscillator at OSCCON's eight frequencies (31.25 kHz after a reset) with IOFS and OSTS,
  the clock changed by SCS, the watchdog's periods and SWDTEN, Sleep;
- not modelled: the SSP, OSCTUNE, Timer1's oscillator as the device's clock, the program memory's access by EECON1 (each said),
  capture and compare, the two-speed start-up, the fail-safe clock monitor. Its data sheet leaves IOFS at 31.25 kHz open: 0 here.

And the PIC12F629 and PIC12F675 (`device.PIC12F629`, `device.PIC12F675`), from their data sheet (DS41190G), checked against that only:

- modelled: GPIO (GP3 an input or MCLR, GP4 and GP5 the oscillator's by the configuration word), its pull-ups (WPU) and its change
  interrupt (IOC) a pin each, INT and Timer0's clock on GP2, Timer1 with its gate (T1G, GP4), the comparator and its reference,
  the PIC12F675's A/D converter (four channels, GP1 as its reference), the data EEPROM, the internal oscillator, the watchdog, Sleep;
- the program memory's last word is the factory's, a RETLW with OSCCAL's value: 0x80 here, its centre, unless the `.hex` has its own;
- not modelled: OSCCAL's effect on the frequency, 4 MHz whatever it is (said when a program writes another value than the
  factory's), the clock out on GP4.

And the PIC16F630 and PIC16F676 (`device.PIC16F630`, `device.PIC16F676`), from their data sheet (DS40039F), checked against that only: what the
PIC12F629 and PIC12F675 have, on PORTA (RA3 an input or MCLR), with PORTC's six pins more; the PIC16F676's A/D converter has eight
channels, RA0 to RA2, RA4 and RC0 to RC3. The same is not modelled, and the last word of the program memory is the factory's too.

And the PIC16F818 and PIC16F819 (`device.PIC16F818`, `device.PIC16F819`), from their data sheet (DS39598F), checked against that only:

- modelled: their ports (RA0 to RA4 analog by ADCON1, RA5 to RA7 by the configuration word), the timers, CCP1's PWM on RB2 or, by CCPMX, RB3,
  the A/D converter (five channels) and its references, the data EEPROM, the internal oscillator at OSCCON's eight frequencies
  (31.25 kHz after a reset) with IOFS, the watchdog (16 ms), Sleep;
- not modelled: the SSP, OSCTUNE, the program memory's access by EECON1 (each said), capture and compare, the clock out on RA6.

And the PIC16F684 (`device.PIC16F684`), from its data sheet (DS41202F), checked against that only:

- modelled: PORTA and PORTC as the PIC16F676's, its A/D converter of eight channels, Timer1's gate by T1G or comparator C2, either way up
  (T1GINV), Timer2, the enhanced CCP's PWM on one output (RC5), active-high or active-low, the two comparators (CMCON0) with a flag
  each, the data EEPROM, the internal oscillator at OSCCON's eight frequencies (4 MHz after a reset) with HTS, LTS and OSTS, the
  clock changed by SCS, the watchdog's periods and SWDTEN, Sleep;
- not modelled: the PWM's bridges and its automatic shutdown, OSCTUNE, the ultra low-power wake-up, C2SYNC (each said), capture and
  compare, the two-speed start-up, the fail-safe clock monitor, the clock out on RA4, and, on a crystal, bits 5 and 4 of TRISA, WPUA and
  IOCA, which the device reads as 1.

`Picdem4` puts an 18-pin chip on Microchip's PICDEM 4 (its guide, DS51337B): `new Picdem4(node.mcu, { jumpers })`, with its
LEDs (`leds()`), buttons (`press('S1')`), potentiometers (`setPotentiometer('R33', 0.5)`), clocks and jumpers; not its LCD
nor its RS-232 port. The chips it takes: `PICDEM_4.chips`; an 8-pin PIC12 or a 14-pin PIC16 sits in its other socket and reaches some of its parts
(`picdem4Of('PIC12F675')`, from the board's schematic, which a table of the guide does not agree with).

Its reference is the PIC16F87XA's data sheet (DS39582C). It is checked against that and MPLAB X's
simulator (`test/fixtures/pic16-mplab/` in Silinx's repository, with what differs, and the PIC16F628A's,
`test/fixtures/pic16f628a-mplab/`), not a device. Two things the
data sheet does not settle, as they are here: after an instruction (RETFIE too) that lets a waiting interrupt in, one
more instruction runs before it; and the unknown values after a power-on (the RAM's, W's, the ports' latches') are 0.

Not emulated yet: the CCP modules' capture and compare modes, the USART's synchronous modes, the MSSP's SPI and I2C slave modes, the program memory's access by EECON1, the comparators
and their reference. Left out: the Parallel Slave Port (said when a program turns it on), a crystal's start-up time (Timer1's, `timer1.crystal(hz)`, is
counted at once; with none its clock is RC1's level, given from outside), an external clock's synchronisation delay, the pins' voltages and currents.

## C for the mid-range PIC

`silinx-pic24/pic16-cc` ([#10325](https://github.com/pmnmalo/Silinx/issues/10325)) compiles C for the PIC16F877A, PIC16F627A,
PIC16F628A, PIC16F648A, PIC16F88, PIC12F629, PIC12F675, PIC16F630, PIC16F676, PIC16F818, PIC16F819 and PIC16F684, to their `.hex`, with no assembler or linker apart: the part of C
below. On the PIC12F629, PIC12F675, PIC16F630 and PIC16F676 the program leaves the program memory's last word to the factory's calibration, and with FOSC = INTRCIO it
starts by giving that value to OSCCAL: **a real chip whose last word was erased does not start**, as with any program that reads it.

```js
import { compile } from 'silinx-pic24/pic16-cc';

const r = compile({ files: { 'main.c': source, 'led.h': header }, chip: 'PIC16F877A' });
if (r.ok) new Pic16Node({ hex: r.hex });
else for (const e of r.errors) console.log(`${e.file}:${e.line}: ${e.text}`);
```

- **C's integers of 8, 16 and 32 bits**, `_Bool` and `__bit`: plain `char` is unsigned, `int` has 16 bits, a shift to the right keeps
  its sign, a sum that is too big wraps. The chip multiplies and divides by functions, added when they are used.
- **Arrays, strings, pointers, `struct`, `union` and `enum`:** a `const` array or struct and a string are in the program memory; a
  pointer to a `const` goes to either memory, any other to the data memory alone. First values may be given by an index or a name (`[2] = 5`, `.x = 5`). An array is whole in one bank: 96 bytes at most
  on the PIC16F877A, 80 on the PIC16F628A.
- **`if`, `switch`, `while`, `do`, `for`, `break`, `continue`, `goto`, functions**, several files, the preprocessor (but `#` and `##`).
- **`<xc.h>`:** the registers, their bits and fields by the data sheets' names (`PORTB`, `PORTBbits.RB1`, `RB1`,
  `ADCON0bits.CHS`), `#pragma config`, `NOP()`, `CLRWDT()`, `SLEEP()`; `__delay_ms`, `__delay_us` and `_delay`, exact to the cycle.
  `<stdint.h>`, `<stddef.h>` and `<stdbool.h>` too.
- **`<string.h>`:** `strlen`, `strcpy`, `strncpy`, `strcat`, `strcmp`, `strncmp`, `strchr`, `memcpy`, `memset` and `memcmp`, each in the
  program only when it is called; a source is in either memory. `strchr` in a `const` gives a pointer to a `const`.
- **`<stdio.h>`:** `printf` and `sprintf`, of whole numbers and text: `%d %i %u %x %X %o` (`h`, `hh` and `l` before them), `%c`, `%s`, `%%`, with C's flags,
  a width and a precision up to 200. The format is a string written in the call, read by the compiler: the program has what
  its formats ask for and no more. A value that is not what its conversion takes is an error (`%d` of a `long`). `printf` sends each
  character by the program's own `void putch(char c)`; without one it is an error. As the C standard says, and avr-libc does
  not, `%hhd` cuts its value to a `char` and `%.0d` of a 0 writes nothing. `%f`, `%p`, `%*d` and `snprintf` are errors too.
- **The data EEPROM**, by `<xc.h>` too: `eeprom_read(address)`, `eeprom_write(address, value)`, and `__EEPROM_DATA`, 8 bytes each time, in
  the `.hex` from address 0. Both functions wait for a write in progress; `eeprom_write` returns with its own going on, and turns the
  interrupts off in its sequence alone. The program and the interrupt share one address register: a program that the interrupt may come
  into the middle of puts `di()` and `ei()` around its calls.
- **Bit-fields**, unsigned or `_Bool`, in bytes: from bit 0, in the byte of the one before where it fits, never over two (at most 8 bits).
  One of a single bit is set and cleared by one instruction. One of several is its byte read and written back: what the interrupt
  writes in that byte in between is lost, and it is warned of (but by a pointer): `di()` and `ei()` around it, or two bytes.
- **What it has not is an error on its line**, never other code: `float`, recursion, pointers to functions and assembly.
- **The interrupt:** `void __interrupt() isr(void)`, one, with `ei()` and `di()`. It keeps W, STATUS, PCLATH, and FSR and the compiler's
  own bytes where it changes them. A function that it and the program both call is there twice, each with its own memory. One that
  takes longer than the time between two interrupts leaves the program almost none, as on the chip.
- **Its memory:** a function has one frame, shared with those never active at the same time; the calls one inside
  another, and the interrupt's on top of them, are counted against the chip's stack of 8.
- **What it leaves out of the code:** a copy to a temporary where the variable itself can be read or written, a second test of what an
  instruction has just tested, the bytes of an `int` that a shift or a comparison does not need, a jump to a jump. A `volatile`
  variable and a register are read and written as often as the program says, and in its order.
- **Its warnings:** a comparison that is always the same, a constant that does not fit, `=` in a condition, a statement that does
  nothing, a variable read that nothing gives a value, a function that may end without its value, a variable that the interrupt
  changes and the program uses that is not `volatile`, a bit-field of several bits in a byte that both write.
- **For a debugger, `r.debug`:** each line's first instructions, the functions, and the variables with their addresses and types.

Its C is compared with avr-gcc's, by random programs run on both chips' emulators (`test/pic24-pic16-cc-random.test.js`). It is
not a copy of Microchip's XC8 and does not take all that XC8 takes. The names of the configuration's values are known for the
common ones alone; the others are given by number (`WRT = 3`).

## The PIC18

`silinx-pic24/pic18` ([#5506](https://github.com/pmnmalo/Silinx/issues/5506)) is Microchip's PIC18, 16-bit instruction
words, as the PIC18F452 has it, with its peripherals: an entry of its own, that loads of the mid-range's only the peripherals
they share.

```js
import { Pic18Cpu, parseHex } from 'silinx-pic24/pic18';

const { program, config, ids, warnings } = parseHex(hex);
const cpu = new Pic18Cpu(program, { config, ids });
cpu.run(1000);                       // 1000 instruction cycles (Fosc / 4)
```

- the 75 instructions, their flags and cycles, the 8 x 8 multiplier; the banks and the access bank; INDFn, POSTINCn, POSTDECn,
  PREINCn and PLUSWn of the three FSRs; PCL with PCLATH and PCLATU;
- the 31-level stack, its top as TOSU:TOSH:TOSL, its full and empty ends with STVREN 1 or 0; the fast register stack;
- the table reads, and the table writes' eight holding registers;
- the interrupts' two priorities, or one vector with IPEN 0; their latency (3 cycles from the flag); Sleep;
- the special function registers' reset values and read-only bits, the resets by their causes (RCON, STKPTR);
- the `.hex`: the program, the ID locations, the 14 configuration bytes (`readConfig`), the data EEPROM's bytes.

`Pic18Cpu` is the core alone: its peripherals' registers only keep what is written to them, and the watchdog's time-out is the
caller's (`watchdog()`). `Pic18Mcu` is the device, its clock the board's (`fosc`, the crystal's: four times it with the PLL):

```js
import { Pic18Mcu, parseHex } from 'silinx-pic24/pic18';

const mcu = new Pic18Mcu({ ...parseHex(hex), fosc: 4e6 });
mcu.ports.onChange((pin, value, t) => console.log(pin, value, t));   // what it drives (null: nothing), t in ps
mcu.ports.setInput('RA4', 0);        // a pin's level from outside
mcu.ports.setAnalog('RA0', 2.5);     // or its voltage
mcu.runTo(1e12);                     // to 1 s
```

- the ports with their latches (LAT), PORTB's pull-ups, INT0 to INT2, the PORTB change interrupt, the pins that the
  configuration takes;
- Timer0 of 8 or 16 bits, Timer1 and Timer3 with their 16-bit reads and writes, Timer1's crystal (`mcu.timer1.crystal(32768)`),
  Timer2; the two CCP modules: capture, compare with its special event, PWM, on the timer that T3CON chooses;
- the USART, the A/D converter and the MSSP as an I2C master: the mid-range's, as the two data sheets have them;
- the data EEPROM, and the program memory erased by rows of 64 bytes and written by 8, the device halted 2 ms each time;
- the watchdog (18 ms, its postscaler, SWDTEN); the wake-up's start-up times; the switch to Timer1's oscillator (OSCCON).

Not emulated, and said when a program turns it on: the MSSP's SPI and slave modes, the Parallel Slave Port, the low-voltage
detect, the configuration registers written by the program. Not modelled: the start-up times after a power-on, the pins'
currents, the clock out on RA6. The code protections are read; the table reads' and the program's own writes' are applied. Its reference is the
PIC18FXX2's data sheet (DS39564C), checked against that and MPLAB X's simulator
(`test/fixtures/pic18-mplab/` in Silinx's repository, with what differs), not a device. As in the
mid-range's, the unknown values after a power-on are 0, and one more instruction runs before a waiting interrupt let in by
another. The device ID's revision reads as 0. Where the data sheet differs from itself, its registers' own figures are
followed: STKFUL for a full stack and STKUNF for an empty one (table 3-2 has them the other way round).

The silicon errata (DS80150D, revision B5 of the device) correct nothing of the data sheet that the core follows. Their faults
are not emulated, so a program that runs here may still meet them on such a device: a table write corrupted by a peripheral's
interrupt; EEDATA corrupted unless it is read in the instruction right after the one that sets EECON1's RD, with the interrupts
off, or when RD is set right after a write of EEADR; an instruction skipped when both interrupt priorities are used; wrong table
reads above 0x1FFFFF; the MSSP's BF flag cleared by some instructions when BSR is 0x0F; DAW clearing a carry that was set; a GOTO
at address 0 not executed after a reset.

## The PIC32MX

`silinx-pic24/pic32` ([#5506](https://github.com/pmnmalo/Silinx/issues/5506)) is the core of Microchip's PIC32MX, a MIPS32
release 2 one (MIPS's M4K), in the PIC32MX360F512L: its memories and its peripherals, and the Explorer 16/32 around it.

```js
import { Pic32Mcu } from 'silinx-pic24/pic32';

const pic = new Pic32Mcu(hex, { crystals: { posc: 8e6, sosc: 32768 } });   // the board's crystals, in Hz
pic.uarts[1].onTransmit((c) => process.stdout.write(String.fromCharCode(c)));
pic.ports.onChange((pin, level) => {});                                    // 'RA0'; 0, 1, or null: not driven
pic.ports.setInput('RD6', 0);
pic.adc.setAnalog('RB5', 1.2);                                             // volts
pic.run(80000);                                                            // the system clock's periods
pic.cpu.r[2]; pic.cpu.log;                                                 // v0; what it had to say
```

As a node of a simulation, its time in ps and its pins, each run given the inputs' changes and giving the outputs':

```js
import { Pic32Node } from 'silinx-pic24/pic32';

const node = new Pic32Node({ hex, crystals: { posc: 8e6, sosc: 32768 } });
const { outputs, t } = node.run(1e9, [{ pin: 'RD6', t: 5e8, value: 0 }]);   // outputs: [{ pin, t, value }]
node.setAnalog('RB5', 1.2);
node.messages();                                                            // [{ kind, time, text }]
```

An input changes at its own cycle, whatever instruction is under way; the outputs have the pull-ups' 1 too
(`node.mcu.ports.pulled(pin)`). When a program goes no further the peripherals run on, the watchdog among them.

The Explorer 16/32 with the PIC32MX360F512L's module, around a node:

```js
import { Pic32Explorer1632 } from 'silinx-pic24/pic32';

const board = new Pic32Explorer1632(node);
board.press('S3'); board.setPotentiometer(0.2); board.setTemperature(30);
board.leds(); board.lcd.lines(); board.eeprom.mem;                          // { D3: true, … }; its two rows; its bytes
```

The core:

- **MIPS32 release 2's integer instructions**, the branches' and jumps' delay slots, the likely branches, the multiply /
  divide unit's HI and LO, LL and SC;
- **MIPS16e**: its 16-bit instructions, EXTEND, SAVE and RESTORE, JALX and the jumps by an address's bit 0 between both sets;
- **coprocessor 0**: Status, Cause, EPC, BadVAddr, EBase, IntCtl, SRSCtl, Count and Compare, the configuration registers;
- **the exceptions**, each at its vector, with EPC and BD right in a delay slot, those a program did not ask for said; the
  interrupts as an external controller asks for them (`cpu.request(level, vector, set)`), their vectors' spacing, the
  shadow register set, WAIT;
- **the fixed mapping** of the addresses (kseg0, kseg1, kuseg), user mode, a bus error where there is no memory (unless BMXCON's
  BMXERRDS or BMXERRIS is 0: then none, said, and 0 read);
- **the `.hex`** by physical or virtual address, its configuration words.

The chip's peripherals, each register with its CLR, SET and INV:

- **the interrupt controller**: the requests, their priorities and subpriorities, one vector or each its own, the register set, the
  five external interrupts;
- **the ports** A to G (TRIS, PORT, LAT, ODC), the pins that JTAG, the analog inputs or a module take, the change notification;
- **the clocks**: the oscillators, the PLL and the dividers by the configuration words, a change by the program (OSCCON, unlocked
  by SYSKEY), the peripheral bus's clock; WAIT's Idle and Sleep, and what each stops;
- **Timer1 to Timer5**, alone or in 32-bit pairs, by the clock, a pin or the secondary oscillator, gated;
- **UART1 and UART2** and **SPI1 and SPI2**, bit by bit on their pins, their buffers, errors and requests, CTS and RTS, the SPI
  as a master or a slave in its four modes; a character or a word can be given and taken whole too (`onTransmit`, `receive`,
  `onTransfer`);
- **the A/D converter**: its triggers, its clock, the scan, the two buffers, the alternate inputs, the external references, the formats;
- **the parallel master port**: both strobes' modes, 8 and 16 bits, the chip selects, the waits, the address on the data's pins, its
  steps, each access on the pins cycle by cycle;
- **the watchdog and the resets** (`pic.reset('EXTR')`), RCON's causes.

What it does not do, or assumes:

- an instruction takes 1 cycle and an interrupt's entry 1 more. A product waits 1 or 2 for its result, a division 12, 19, 26
  or 33 by its dividend's size (the data sheet's table 3-1). The flash's wait states, the prefetch cache and the clock that an
  instruction waits for the load just before it are not modelled: the registers that set them (CHECON, the bus matrix's others) are kept only;
- not there, said when the program touches one of their registers: I2C, input capture, output compare, DMA,
  the comparators and their reference, the real-time clock, the flash's programming, the CRC. Not there and said when set: the
  UARTs' infrared, ABAUD, simplex RTS and ADM_EN, the SPI's framed mode, the parallel port's slave modes;
- an oscillator starts and the PLL locks in their nominal times; the FRC and the LPRC have no error;
- the request of the change notification comes back while a pin differs from what the program last read of its port, as the manual
  has it read before the flag is cleared; a port's pin that is analog reads 0 (the ports' section; the converter's own text of
  AD1PCFG says 1); the converter samples at once, its capacitor not modelled;
- a write to coprocessor 0 is seen by the next instruction: the device may need others between (its hazards), not said;
- CACHE, PREF, SYNC and SYNCI do nothing; the trace registers, and Status's RE (the bytes reversed in user mode), are not
  emulated, said; of the debug exceptions there is SDBBP's only;
- where the instruction set leaves a result undefined (a division by 0, a jump in a delay slot) it is said, and one result given;
- the register values that a reset leaves undefined are 0 at the start.

**What it is checked against** (Microchip's own documents, read by hand):

- the *PIC32 Family Reference Manual*, section 2, the M4K core (DS61113E): coprocessor 0's registers, their bits and their values
  after a reset, the modes, the interrupts' conditions, the multiply unit;
- its section 8, the interrupts (DS61108E): the vectors' addresses, the register sets, what ends WAIT;
- the *PIC32MX3XX/4XX* data sheet (DS61143H): the memories and the configuration words' addresses, the names of the
  instructions and what each does, the multiply / divide unit's latencies. (For a division the manual says 12, 20, 28 or 35 clocks:
  the data sheet's, the chip's own, are used.)
- the manual's sections of the peripherals: oscillators (DS61112H), I/O ports (DS61120D), timers (DS61105F), UART (DS61107G), SPI
  (DS61106G), A/D converter (DS61104E), parallel master port (DS60001128H), resets (DS61118E), watchdog (DS61114E), power saving (DS61130F), memories and prefetch
  (DS61115E, DS61119E), with the data sheet's register map, pins, interrupt numbers and limits. Some are of later chips of the family
  too: where one differs from the data sheet, the data sheet's is used.

MIPS32's encodings agree with the tests of LLVM's assembler (`llvm/test/MC/Mips` at `llvmorg-23.1.8`): each instruction with its
bytes there, by whole words but for BLTZ and JALX, by some of their bits.

EXT, MOVZ, MOVN, RDPGPR, WRPGPR and MIPS16e have no bytes there, and Microchip's documents give no encoding: they are checked
against MPLAB X's simulator, as the rest of the core and the peripherals are, by 41 programs of Silinx's own
(`test/fixtures/pic32-mplab/` in Silinx's repository, with what differs; MIPS16e's NEG is open).

**What it is not checked against:** a compiler's program, or a device.

## The package

It imports nothing of Silinx and no npm package (`test/silinx-pic24-package.test.js`). Its tests are Silinx's,
`test/pic24-*.test.js` (the mid-range's `test/pic24-pic16-*.test.js`, the PIC18's `test/pic24-pic18-*.test.js`, the PIC32's
`test/pic24-pic32-*.test.js`).

It is published on npm (`npm install silinx-pic24`), with npm's provenance, from its own tags
([#5509](https://github.com/pmnmalo/Silinx/issues/5509)). A release: `node scripts/changelog-release.mjs X --package
silinx-pic24` (its [changes/](changes/) assembled into [CHANGELOG.md](CHANGELOG.md)), `npm version X -w silinx-pic24
--no-git-tag-version`, `node scripts/sync-version.mjs --package silinx-pic24`, a commit on `main`, then the tag
`silinx-pic24-vX`: it starts Silinx's CI, and `.github/workflows/silinx-pic24-release.yml` publishes the package once
that run has passed.

Licence: MIT ([LICENSE](LICENSE)).
