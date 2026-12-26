# MPLAB X's simulator as the dsPIC33EP512MU810's oracle (#10949)

MPLAB X's simulator is to be `silinx-pic24/dspic`'s oracle, as it is the PIC24's ([its README](../pic24-mplab/README.md),
#5483): the same `.hex` runs in both, and their traces are compared instruction by instruction. The traces are MPLAB X 6.35.1's
(2026-12-26); what is known to differ is in `known.txt`, each with its reason, and any other difference fails.

- `src/<name>.s`: Silinx's own test programs (MIT, no Microchip code): `accumulators`, `multiply`, `prefetch`, `do`,
  `addressing` (modulo and bit-reversed), `flow33e` (the dsPIC33E's own instructions), `traps`, `trapdiv`, `trapstack`,
  `interrupts`, `pages` (the data above 0x7FFF), `sfrs`, `spaces` and `divfw1`. `watch` names the SFRs a program's rows
  have too (`acc`: the two accumulators' six), and it ends at `done: bra done`.
- Their `.hex` files are not kept: `test/pic24-dspic-trace-lib.mjs` assembles them with the package's assembler
  (`dspAssemble`, whose words are checked against xc16-as's), the watchdog and the JTAG port off, the clock the reset's. A
  trace holds its `.hex`'s SHA-256: one made of an older source is refused.
- `traces/<name>.trace`: MPLAB X's reference traces, made on a computer with MPLAB X, never in CI.

`test/pic24-dspic-mplab-oracle.test.js` compares the emulator with each trace, row by row, up to its end or to where the PC
goes another way. A difference says only that the two differ: the family's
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
- where the write-back rounds, by CORCON's RND (`prefetch`), and whether MUL.xx to an accumulator saturates (`accumulators`);
- a REPEATed division by 0: the turns left after the trap's return (`trapdiv`);
- the addresses of AD2CSSL and AD2CON4 (`sfrs`): 0x0270 and 0x0272 in the register map, 0x0370 and 0x0372 by ADC1's offsets.

## What MPLAB X 6.35.1 gave

14 programs, 1614 instructions. Four differences were the emulator's, corrected by the documents: #10954, #10955, #10957,
#10958. The rows are the first ones that differ.

Three more by the CPU section of the family's manual, DS70359B, and the timers', DS70362B (#10961): RA in a REPEAT's last turn
(#11050), EDT in a loop's last two instructions (#11051), a timer's flag with a prescaler (#11053); and one no program here has,
a period of 0 (#11052).

The simulator's, by the documents:

- W15 is 0x0800 after a reset, in every program: 0x1000 (DS70616G section 4.4.4; DS70000157G, W15's description).
- DA and DL go down when a DO loop's last pass begins (`do` row 10): when the loop ends (DS70000157G section 2.16.3).
- MPY and MPY.N leave OA and OB clear when the product is past bit 31 (`multiply` rows 14, 41): both are affected
  (DS70000157G, MPY and MPY.N). The next MAC sets them.
- W6 * W6 in the mixed-sign mode is signed (`multiply` row 79): W4 and W6 are unsigned (DS70000157G section 4.21).
- ED and EDAC change DC, N and C (`multiply` row 143): the accumulators' bits alone (DS70000157G, ED and EDAC).

- EDT set by a loop's last instruction but one gives no more turn (`do` row 172): one more, as by the last one (DS70359B section
  2.9.2, Early Termination).
- CORCON's SFA written by a program is kept (`sfrs` row 13), and stays on in the handler of an interrupt taken in a stack frame
  (`interrupts` row 25): it is read-only, and an interrupt stacks it, then clears it (DS70359B section 2.3.5).
- A fifth DO in four takes no trap (`trapstack` row 12): DO_OVR and a generic soft trap (DS70359B section 2.9.2, DO Stack).
- MAC in the unsigned mode extends a product past bit 31 as a sign (`multiply` row 48): unsigned operands are extended with zeros
  (DS70359B section 2.6.2, which says it of the product in the mixed mode with two unsigned operands).

Ours by analogy, not the data sheet's: table 4-73 of DS70616G, which the emulator follows for a pointer that leaves its page
(#10958), has no line for two cases. A write that goes below page 1 is taken as a read is: DSWPAG stays 1, the address is the
base data space's (MPLAB X turns it to 0). An instruction that reads and writes at one pointer (`bset [w1++], #1`) turns DSRPAG
and DSWPAG both (MPLAB X turns DSWPAG alone).

No difference but in the steps: a skip over a two-word instruction is a step more in MPLAB X, the second word run as a NOP
(`flow33e` row 12), which is how the device does it (DS70000157G, the instructions' cycles: three, two of them NOPs).

Open, neither called wrong; the emulator stays as it is:

- DC of a word's operation (`prefetch`): the PIC24's README.
- DIVF by W1 (`divfw1`): 0xFFFF in MPLAB X; 0x8000 with OV here. The manual does not say.
- CORCON's US 3 (`multiply` row 102), reserved (DS70359B register 2-2), is signed or mixed in MPLAB X, unsigned here.
- DCOUNT once EDT is set (`do` row 163): cleared in MPLAB X, left here.
- An X prefetch from the Y data space (`spaces` row 10): an address error trap in MPLAB X; a read of 0 here. Not said.
- The arithmetic traps come an instruction earlier in MPLAB X, DIV0ERR with MATHERR (`trapdiv` row 7, `traps` row 20).
- AD2CSSL and AD2CON4 answer at 0x0370 and 0x0372 in MPLAB X, not at the register map's 0x0270 and 0x0272 (`sfrs` rows 20, 21).
- A division's steps, a timer's first count (DS70362B's figure 11-4 does not say how long after TON it comes): the PIC24's README.
