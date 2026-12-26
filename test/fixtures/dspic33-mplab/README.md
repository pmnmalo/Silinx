# MPLAB X's simulator as the dsPIC33EP512MU810's oracle (#10949)

MPLAB X's simulator is to be `silinx-pic24/dspic`'s oracle, as it is the PIC24's ([its README](../pic24-mplab/README.md),
#5483): the same `.hex` runs in both, and their traces are compared instruction by instruction. **No reference trace has
been made yet:** until a program has one its comparison is skipped.

- `src/<name>.s`: Silinx's own test programs (MIT, no Microchip code): `accumulators`, `multiply`, `prefetch`, `do`,
  `addressing` (modulo and bit-reversed), `flow33e` (the dsPIC33E's own instructions), `traps`, `trapdiv`, `trapstack`,
  `interrupts`, `pages` (the data above 0x7FFF), `sfrs`, `spaces` and `divfw1`. `watch` names the SFRs a program's rows
  have too (`acc`: the two accumulators' six), and it ends at `done: bra done`.
- Their `.hex` files are not kept: `test/pic24-dspic-trace-lib.mjs` assembles them with the package's assembler
  (`dspAssemble`, whose words are checked against xc16-as's), the watchdog and the JTAG port off, the clock the reset's. A
  trace holds its `.hex`'s SHA-256: one made of an older source is refused.
- `traces/<name>.trace`: MPLAB X's reference traces, made on a computer with MPLAB X, never in CI.

`test/pic24-dspic-mplab-oracle.test.js` compares the emulator with each trace and says the first divergence: its row, the
PC of the instruction before it, and every column that differs. A divergence says only that the two differ: the family's
manuals are read before either is called wrong, and each becomes an issue of its own, fixed with a regression test when
the emulator is.

## Making the reference traces

On a computer with MPLAB X (v6.x), Node.js 22 and this repository checked out:

```bash
node scripts/dspic33-mplab-traces.mjs
```

It takes the PIC24 script's options (`--mdb`, `--only`, `--work`, `--commands`, `--parse`), installs nothing and sends
nothing anywhere. Then commit `test/fixtures/dspic33-mplab/traces/`: only the registers of Silinx's own programs.

A row and the comparison are the PIC24's (its README): the PC, W0-W15, SR, RCOUNT and the watched SFRs after each `stepi`.
The accumulators are read at their SFRs. The address an exception or a call pushes has the stack frame's SFA in its bit 0.

## What the traces are to settle

The manuals do not say, or say it twice differently:

- what an X prefetch reads in the Y data space, and a Y prefetch in X's (`spaces`): the emulator reads 0;
- DIVF by W1, where it keeps its remainder (`divfw1`);
- in which of a DO loop's last instructions EDT may be set and still end that turn (`do`);
- where the write-back rounds, by CORCON's RND (`prefetch`), and whether MUL.xx to an accumulator saturates (`accumulators`);
- a pointer that steps past its page's end (`pages`): the emulator leaves the page register as it is;
- a REPEATed division by 0: the turns left after the trap's return (`trapdiv`);
- the addresses of AD2CSSL and AD2CON4 (`sfrs`): 0x0270 and 0x0272 in the register map, 0x0370 and 0x0372 by ADC1's offsets.
