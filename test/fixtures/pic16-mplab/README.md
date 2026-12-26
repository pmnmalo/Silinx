# MPLAB X's simulator as the PIC16F877A's oracle (#5506)

MPLAB X's simulator is to be `silinx-pic24/pic16`'s oracle, as it is the PIC24's ([its README](../pic24-mplab/README.md),
#5483): the same `.hex` runs in both, and their traces are compared instruction by instruction. The traces are MPLAB X 6.35.1's
(2026-12-26); what is known to differ is in `known.txt`, each with its reason, and any other difference fails.

- `src/<name>.asm`: Silinx's own test programs (MIT, no Microchip code): `alu`, `banks`, `flow`, `interrupts`, `ports`,
  `sfrs`, `timers`, `usart`. `watch` names the registers whose values a program's rows have too (never RCREG: a read
  changes it), `config` is its configuration word, and it ends at `done: goto done`.
- Their `.hex` files are not kept: `test/pic24-pic16-trace-lib.mjs` assembles the programs (its opcodes are the data
  sheet's table 15-2), for the test and for the script alike. A trace holds its `.hex`'s SHA-256: one made of an
  older source is refused.
- `traces/<name>.trace`: MPLAB X's reference traces, made on a computer with MPLAB X, never in CI.

`test/pic24-pic16-mplab-oracle.test.js` compares the emulator with each trace, row by row, up to its end or to where the PC
goes another way. Every fault found becomes an issue of its own,
fixed with a regression test.

## Making the reference traces

On a computer with MPLAB X (v6.x), Node.js 22 and this repository checked out:

```bash
node scripts/pic16-mplab-traces.mjs
```

It finds MDB, MPLAB X's command-line debugger, and takes the PIC24 script's options (`--mdb`, `--only`, `--work`,
`--commands`, `--parse`). It installs nothing and sends nothing anywhere. Then commit `test/fixtures/pic16-mplab/traces/`.

MDB's output for this device was not seen when the script was written. The reading (`parseMdbLog`,
`test/pic24-pic16-trace-lib.mjs`) takes a line's hexadecimal bytes after an address and its colon, or the bytes alone;
if it fails it says which row and read, quoting MDB's text, and `--parse <the scratch folder>` reads the logs again once
it is adjusted.

## A row

The state after the reset, then after each `stepi`: PCL, STATUS, FSR, PCLATH, INTCON, the file registers 0x20 to 0x2F and
the program's watched registers, each as `x /r1xb <address>` gives it.

- W is at no address of the data memory: the programs write it to the file registers.
- The PC's high bits are at none either: a row has its low 8 bits.
- A step of the emulator is an instruction or an interrupt's entry. MDB's `stepi` may run the entry with the handler's first
  instruction: the comparison then takes both. Any other difference is a divergence.
- The RAM and the pins with nothing on them are 0 in the emulator; if the simulator's are not, the first rows say so.
- Sleep is not traced (SLEEP with an interrupt pending, a NOP, is), nor what a pin receives: both need a stimulus.

What the traces are to settle, where the data sheet does not: how many instructions run after GIE lets a pending
interrupt in (`interrupts`), Timer0's count after a write to TMR0 (`timers`), the cycle at which TXIF and TRMT change
(`usart`).

## What MPLAB X 6.35.1 gave

8 programs, 475 instructions; `alu`, `banks`, `flow`, `ports` and `sfrs` are the same to the end. Open, neither called wrong
(#10961): Timer0's first count after a write of OPTION_REG that changes its clock or its prescaler (`interrupts` row 8, `timers` row 5), a cycle
earlier in MPLAB X, which DS39582C does not give; after a write to TMR0 the two are the same, with section 5.0's two inhibited cycles.

The simulator's: the USART's transmitter (`usart` row 5). TXIF is set when TXEN is, and TRMT falls as a word goes to the shift
register (section 10.2.1, figure 10-2); in MPLAB X TXIF waits for SPEN and TRMT stays 1.
