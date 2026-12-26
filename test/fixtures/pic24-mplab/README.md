# MPLAB X's simulator as the PIC24 emulator's oracle (#5483)

MPLAB X's simulator is silinx-pic24's oracle, as ISE is the open FPGA toolchain's: the same `.hex` runs in both, and
their traces are compared instruction by instruction: the PC, W0-W15, SR, RCOUNT and the SFRs a program watches.

- `src/<name>.s`: Silinx's own test programs (MIT, no Microchip code), in xc16-as's syntax, one a subject: `alu`,
  `shift`, `bits`, `move` (the addressing modes, the stack, the table reads and writes, the EDS window), `muldiv`
  (with REPEAT), `flow` (every branch condition, the skips, the calls), `interrupts` (Timer1, a masked interrupt and
  DISI, an address error trap, Idle), and each peripheral of #5481: `gpio`, `timers`, `uart`, `spi`, `i2c`, `adc`,
  `pmp`, `pps`, `osc`. Each program's `_main` ends in `_done: bra _done`.
- `hex/<name>.hex`: their builds by Silinx's XC16 (`@silinx/xc16`, on its own runtime);
  `node scripts/pic24-trace-programs.mjs` makes them again after a program changes, and writes `programs.json`'s
  `steps` (the emulator's steps to `_done`, and two more) and `sha256` (the `.hex`'s).
- `programs.json`: the programs, in order, with the SFRs each watches (`watch`, `gb610-names.js`' names; never a
  register a read changes, a receive buffer).
- `traces/<name>.trace`: MPLAB X's reference traces, made by `scripts/pic24-mplab-traces.mjs` on a computer with MPLAB
  X, never in CI.
- `known.txt`: what is known to differ, by program, rows and register, both values and the reason: `open` (its issue named)
  or `simulator` (the document that says so). Any other difference fails, and so does a line that is not true any more.
  `node scripts/pic24-mplab-traces.mjs --known` writes the lines of what differs now; the reasons are a person's to write
  (`test/pic24-known-lib.mjs` has the format).

`test/pic24-mplab-oracle.test.js` compares the emulator with each trace, row by row, up to its end or to where the PC
goes another way (`end` in `known.txt`); each test's name has the rows compared. `test/xc16-pic24-trace-programs.test.js` checks the
committed `.hex` files are Silinx's XC16's build of the sources. Every fault found becomes an issue of its own,
fixed with a regression test.

## Making the reference traces

On a computer with MPLAB X (v6.x; its simulator, MDB, is part of it), Node.js 22 and this repository checked out:

```bash
node scripts/pic24-mplab-traces.mjs
```

It finds MDB where MPLAB X installs it (on macOS `/Applications/microchip/mplabx/<version>/mplab_platform/bin/mdb.sh`, or
the same `mplab_platform` inside that folder's `mplab_ide.app/Contents/Resources`;
`/opt/microchip/mplabx/…` on Linux, `C:\Program Files\Microchip\MPLABX\…\mdb.bat` on Windows; `--mdb <path>` another),
writes each program's command file to a scratch folder, runs MDB on it and reads its output back into
`traces/<name>.trace`. `--only alu,flow` runs some programs. It installs nothing and sends nothing anywhere. Then commit
`test/fixtures/pic24-mplab/traces/` (only Silinx's programs' register values: no Microchip code or file).

Each command file is: `device PIC24FJ1024GB610`, `hwtool SIM`, `program "<name>.hex"`, then, for the reset and after
each `stepi`, the reads of the row after their markers (`echo @r <row> <name>`, then `x /r<n>xh <address>`: the RAM's
half-words in hexadecimal; the PC from PCL and PCH). MDB's exact output of `x` was not seen when the script was written:
the reading takes a line's hexadecimal words after an address and its colon, or the words alone. If it fails, it says
which row and read, quoting MDB's text; the logs stay in the scratch folder, and

```bash
node scripts/pic24-mplab-traces.mjs --parse <the scratch folder>
```

reads them again once the reading is adjusted (`parseMdbLog`, `test/pic24-trace-lib.mjs`), without running MDB.
`--commands` writes the command files only, to try one by hand (`mdb.sh <name>.mdb.txt`).

## The comparison

A row of the emulator is the state after its `step()`: one instruction, one iteration of a REPEAT, or an exception's
entry (no instruction run, its PC pushed). MDB's `stepi` may run an exception's entry with its handler's first
instruction, or a whole REPEAT, as one step: where the emulator's PC and RCOUNT are not yet MPLAB X's after such a step,
it steps again; and a trap's entry with the instruction that caused it. A skip over two words is a row more in MPLAB X, at the
second word, run as a NOP. Any other difference is one.

The programs run with the JTAG port off (FICD) and the watchdog off (FWDT); the oscillator is the reset's (FRC through
its postscaler). The analog inputs have no voltage (the ADC reads what the simulator's pins give, with no stimulus).

## What MPLAB X 6.35.1 gave

16 programs, 1611 instructions (2026-12-26); `bits`, `flow`, `gpio`, `pps`, `osc` and `uart` are the same to the end. The
documents read (#10961) call the emulator wrong in three things, corrected: DSRPAG and DSWPAG after a reset (#11028), UTXEN once
UARTEN is cleared (#11029), the SPI's transmit buffer (#11030).

Open, the emulator as it is (#10960, #10961):

- DC of a word's operation (`alu` row 71, `shift` 15, `move` 37, `muldiv` 37): the carry out of bit 3 in MPLAB X, of bit 7
  here. DS70000157G says both: SR's description the 8th low-order bit for words, as DS30010074's register 3-1, the example of
  INC W1, W2 (0xFF7F to 0xFF80, DC 1) the 4th. A real chip settles it (#10960).
- RCOUNT 0 in a REPEAT's last turn (`muldiv` row 263): SR's RA is cleared before it in MPLAB X, after it here,
  as DS70000157G section 2.16.2 says. The dsPIC33E's own manual has it before, and its emulator too (#11050); the PIC24F's
  document that would say it cycle by cycle is not at hand.
- A division's steps under REPEAT: the quotients and the remainders are the same, what is between is not, nor C at the end,
  whose value the manual says is not to be used.
- Timer1's first count after TON (`interrupts` row 61, `timers` 24), a cycle later in MPLAB X: DS39704A gives none. T1IF
  (`timers` 35): MPLAB X sets it as the count reaches PR1, the emulator as it goes back to 0; the manual's figure 14-5 shows a 1:1
  prescaler, where the two are a cycle apart, not the program's 1:8. The dsPIC33E's figure has a prescaler, and its emulator
  follows it (#11053).

The simulator's:

- A write to the EPMP's window (`pmp` row 23): an address error trap. DS30010074's table 4-13 has one for page 0 alone; the
  program's is page 4.
- The SPI's word (`spi` row 19), the I2C's start condition (`i2c` 23) and the conversion (`adc` 55) never end: SPIRBF, SEN and DONE
  are as they were after 700 steps, and the programs stay in their wait loops.

## LabWired, the second cross-check

LabWired (github.com/w1ne/labwired-core, MIT, Rust) has a dsPIC33FJ32MC204 model: the same programs' ELF files (built
by Silinx's XC16) run in it as a cross-check, on the instructions both emulate only (not REPEAT, DIV, MUL, the table
reads and writes, PSV / EDS or the traps; not the PIC24FJ1024GB610's peripherals or memory map): `alu`, `shift`, `bits`
and `flow`. It is not set up yet: it needs Rust (`cargo build --release -p labwired-cli`) or its release's binary,
which is the user's decision; its trace's format (`labwired run --chip … --firmware <ELF> --trace`) is to be read then.
