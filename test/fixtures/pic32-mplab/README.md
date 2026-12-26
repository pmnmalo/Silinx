# MPLAB X's simulator as the PIC32MX360F512L's oracle (#10976)

MPLAB X's simulator is `silinx-pic24/pic32`'s oracle, as it is the PIC24's ([its README](../pic24-mplab/README.md), #5483): the
same `.hex` runs in both, and their traces are compared instruction by instruction. The traces are MPLAB X 6.35.1's
(2026-12-26); what is known to differ is in `known.txt`, each with its reason, and any other difference fails.

- `src/<name>.s`: Silinx's own test programs (MIT, no Microchip code). The instructions: `alu`, `memory`, `unaligned`, `muldiv`,
  `divedge`, `flow`, `linklikely`, `jumpflash`, `mips16`, `mips16ext`, `mips16neg`. The exceptions: `except`, `break`, `slot`,
  `buserr`, `buserroff`. Coprocessor 0: `cp0`, `status`, `count`, `coretimer`, `softint`. The peripherals: `ports`,
  `cn`, `timer1`, `timer23`, `timerint`, `uart`, `uartloop`, `spi`, `adc`, `pmp`, `osc`, `swreset`; `masks-*` write ones, then
  zeros, to their registers, for the bits each has. `watch` names the registers a program's rows have too, and it ends at
  `done`, a branch to itself.
- Their `.hex` files are not kept: `test/pic24-pic32-asm.mjs` assembles them, by the package's tests' tables of the
  instructions. A trace holds its `.hex`'s SHA-256: one made of an older source is refused.
- `traces/<name>.trace`: MPLAB X's reference traces, made on a computer with MPLAB X, never in CI.

`test/pic24-pic32-mplab-oracle.test.js` compares the emulator with each trace, row by row, up to its end or to where the PC goes
another way. A difference says only that the two differ: the documents are read before either is called wrong, and each of the
emulator's becomes an issue of its own, fixed with a regression test.

## Making the reference traces

On a computer with MPLAB X (v6.x), Node.js 22 and this repository checked out:

```bash
node scripts/pic32-mplab-traces.mjs
```

It takes the PIC24 script's options (`--mdb`, `--only`, `--work`, `--commands`, `--parse`, `--known`), installs nothing and sends
nothing anywhere. It takes about four minutes. Then commit `test/fixtures/pic32-mplab/traces/`: only the registers of Silinx's
own programs.

A row is the PC, the 31 registers but `zero`, HI, LO, nine registers of coprocessor 0 and the watched ones, in hexadecimal
without leading zeros. How MDB steps this chip:

- an instruction that waits (MFLO after a division, the one after MTC0) takes several `stepi` at its address: one row, the last;
- HI and LO show a result one or two rows late, as the multiplier works beside the program. No program sees it (MFHI and MFLO
  wait), so the comparison does not count it;
- a jump in an interrupt's handler hid its delay slot's row, though not in `jumpflash`; the cause is not known, and the handlers
  have no jumps.

**Not compared:** the reserved instructions, REGIMM's and coprocessor 2's, at which MPLAB X's simulator stops; the floating
point's, which it passes over with no Coprocessor Unusable exception (DS61113E section 2.12.9) and then stops; and what comes after
the row where the PC goes another way (`break`, `buserroff`, `coretimer`, `linklikely`, `slot`, `timerint`).

## What MPLAB X 6.35.1 gave

41 programs, 3243 instructions. EXT, INS, MOVZ, MOVN, RDPGPR, WRPGPR and MIPS16e, which had no second source, do in it what they do
here, MIPS16e's NEG apart. Three differences were the emulator's, corrected by the documents: #10983, #10984 and #10985 (this one by
the document alone: MPLAB X's simulator has it too). The rows are the first ones that differ.

The simulator's, by the documents:

- DS61143H, the exceptions' and the instructions' tables: BREAK raises an exception; passed over in MPLAB X (`break` row 8).
- DS61113E section 2.12.9: an exception in a delay slot has BD at 1 and the branch's address in EPC; not in MPLAB X (`slot` row
  9).
- DS61143H, the instructions' table: BLTZAL, BLTZALL and BGEZALL write r31 taken or not; MPLAB X only when taken (`flow` row 28,
  `linklikely` row 5).
- DS61143H, the instructions' table: a likely branch not taken skips its delay slot; run in MPLAB X (`linklikely` row 7).
- DS61113E section 2.12.2: a bus error does not write BadVAddr; it does in MPLAB X (`buserr` row 12).
- DS61113E section 2.12.2, DS61115E section 3.5.2: an address error is an unaligned address's, or a kernel address's in user
  mode; an address with no memory gives a bus error, address 0 too, out of the error level; an address error in MPLAB X
  (`buserr` row 37).
- MD00086, SWL's figure of the bytes stored: in a little-endian word, three at offset 2 and four at offset 3; two in MPLAB X
  (`memory` row 35, `unaligned` row 16).
- MD00249 sections 4.1 and 4.8.8: an exception cancels its instruction, and this core's bus errors are precise, so the load that
  raises one leaves its register as it was; 0 in MPLAB X (`buserr` row 12).
- MD00249 tables 5.15 and 5.21: PRId's company is 1 and its processor 0x87, and Debug's EJTAG version is 2, read out of debug mode
  too; PRId is 0 and the version's bit 16 is 0 in MPLAB X (`cp0` rows 6 and 7).
- DS61113E register 2-5: Status's bits 15-13, 9 and 8 are not there, and a program sets no SR; MPLAB X keeps them (`status` row
  6).
- DS61113E register 2-9: Cause's IP1 and IP0 are read as written; 0 in MPLAB X (`softint` row 33).
- DS61113E register 2-13: Config's SB is 0, K23 read-only; SB 1 and K23 written in MPLAB X (`cp0` row 2).
- DS61143H table 4-1: BMXCON after a reset; its arbitration mode 1 in MPLAB X (`masks-system` row 0).
- DS61115E register 3-1: BMXERRDS at 0 turns off the bus errors of an address with nothing there; raised in MPLAB X (`buserroff`
  row 16).
- DS61143H table 1: 32 KB of data memory; BMXDRMSZ says 128 KB in MPLAB X (`masks-system` row 0).
- DS61115E registers 3-2 to 3-4, 3-6: the low 11 bits are always 0; all kept in MPLAB X (`masks-system` row 52).
- DS61114E register 9-1: WDTCON's ON; 0x600 whatever is written in MPLAB X (`masks-system` row 0).
- DS61112H register 6-1: SOSCRDY 0 with its oscillator off, FRCDIV 001 after a reset; 1 and 000 in MPLAB X (`osc` row 0).
- DS61112H register 6-2: OSCTUN is not written with the system locked; written in MPLAB X (`osc` row 4).
- DS61118E: a software reset sets SWR alone; POR and BOR set again in MPLAB X (`swreset` row 27).
- DS61106G: SPIxSTAT's flags and the module's requests; always 0 in MPLAB X (`spi` row 0).
- DS61143H, the SPI's register map: SPIxCON has no bit 14; kept in MPLAB X (`masks-serialcon` row 44).
- DS61107G: UxSTA's UTXBRK is kept until its Break is sent; not in MPLAB X (`masks-serialcon` row 14).
- DS60001128H: PMMODE's BUSY during an access; 0 in MPLAB X (`pmp` row 20).
- DS60001128H: PMADDR steps after an access with INCM 01; not in MPLAB X (`pmp` row 25).
- DS61120D, DS61143H's DDPCON: the JTAG port has its pins until JTAGEN is 0, an open drain drives no 1; both read as LATA in
  MPLAB X (`ports` row 8).
- DS61108E register 8-2: INTSTAT is the latest interrupt presented; back to 0 with its request in MPLAB X (`softint` row 44).
- DS61105F tables 14-3 and 14-4: a timer's first count after ON; a cycle later in MPLAB X (`timer1` row 8, `timer23` row 11).
- DS61105F section 14.3.3: at 1:N the count goes to 0 N timer clocks after the match; N - 1 in MPLAB X (`timer1` row 98,
  `timer23` row 38).
- DS61105F section 14.3.3: Timer1's event is half a timer clock after its match, and T1IF 1 PBCLK and 2 SYSCLK later; sooner in
  MPLAB X (`timer1` row 72).

Open, neither called wrong (#10986); the emulator stays as it is:

- Status's EXL and IE after a reset, not defined (MD00249 section 5.2.5): 1 in MPLAB X, 0 here (every program).
- A second SC with no LL before it, not defined (MD00249, SC: its result is unpredictable): stored, 1 given in MPLAB X; not here
  (`memory` row 47).
- MIPS16e's NEG: the other register written in MPLAB X (`mips16neg` row 7).
- HI and LO after a division by zero, not defined (MD00086, DIV and DIVU; `divedge` row 10).
- Config3's ITL, preset by the chip's maker (MD00249 table 5.20): 1 in MPLAB X, 0 here (`cp0` row 5).
- Count's phase, it goes up every other cycle, and its value once stopped by Cause's DC (`count` row 2, `alu` row 58).
- The core timer's and the software interrupts' requests: one or two instructions later in MPLAB X (`coretimer` row 53,
  `softint` row 33).
- The end of a conversion: two cycles later in MPLAB X (`adc` row 53).
- TRMT, and the moment a character is received: up to three cycles later in MPLAB X (`uart` row 95, `uartloop` row 53).
- TMR1 written with the timer on: its next counts a cycle later in MPLAB X (`timer1` row 113).
- PR1 written below TMR1 with the timer on: from 0 in MPLAB X, counting on here (`timer1` row 129).
- SYSKEY read after the unlock: 1 in MPLAB X, 0 here (`osc` row 22).
- What the SPI reads with nothing on its input (`spi` row 44).

The MIPS manuals named above, not kept here: the MIPS32 M4K Processor Core Software User's Manual, this chip's core (MD00249
revision 02.03), and the MIPS32 Instruction Set (MD00086 revision 6.04). This one is release 6's edition, while the chip is a
release 2 core: an earlier one was not at hand. It still describes SWL, as removed in release 6. NEG waits for MIPS16e's manual
(MD00076-2B-MIPS1632-AFP), the one still wanted: MD00249 only lists it. MD00249 has Count go up every other clock, and gives
neither its phase nor the requests' cycles.
