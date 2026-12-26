# MPLAB X's simulator as the PIC18F452's oracle (#10878)

MPLAB X's simulator is to be `silinx-pic24/pic18`'s oracle, as it is the PIC24's ([its README](../pic24-mplab/README.md),
#5483). The traces are MPLAB X 6.35.1's
(2026-12-26); what is known to differ is in `known.txt`, each with its reason, and any other difference fails.

- `src/<name>.asm`: Silinx's own test programs (MIT, no Microchip code): `alu`, `ccp`, `flow`, `interrupts`, `latches`,
  `memory`, `ports`, `reset`, `sfrs`, `tables`, `timers`, `usart`: every instruction but SLEEP. `watch` names the registers a
  program's rows have too, `banked` after an operand takes it through BSR's bank, and a program ends at `done: bra done`.
- Their `.hex` files are not kept: `test/pic24-pic18-trace-lib.mjs` assembles the programs (its opcodes are the data
  sheet's table 20-2), with one configuration: HS, the watchdog and low-voltage programming off. A trace holds its
  `.hex`'s SHA-256: one made of an older source is refused.
- `traces/<name>.trace`: MPLAB X's reference traces, made on a computer with MPLAB X, never in CI:

```bash
node scripts/pic18-mplab-traces.mjs
```

It takes the PIC24 script's options (`--mdb`, `--only`, `--work`, `--commands`, `--parse`). Then commit
`test/fixtures/pic18-mplab/traces/`. `test/pic24-pic18-mplab-oracle.test.js` compares the emulator with each trace.

## A row

The state after the reset, then after each `stepi`: PCL, STATUS, WREG, BSR, the three FSRs, PROD, STKPTR, INTCON, the file
registers 0x000 to 0x00F and the program's watched registers.

- Never watched: a register that a read changes (RCREG, the FSRs' indirect ones), and TMR0L, TMR1L, TMR3L, whose read
  latches the timer's high byte: the programs copy them to the file registers.
- A step of the emulator is an instruction or an interrupt's entry, which MDB's `stepi` may run with the handler's first
  instruction. The program memory's write, which halts the device 2 ms, is one step.
- `latches` loads the 16-bit timers while they are stopped (#10948), so that nothing there depends on when they count: `timers`
  is compared to row 29 alone, before its 16-bit part.

What the traces are to settle: how many instructions run after GIE lets a pending interrupt in (`interrupts`), an address
that holds nothing (`memory`), the holding registers after a write (`tables`), the timers' count after a write (`timers`).

## What MPLAB X 6.35.1 gave

12 programs, 794 instructions; `ccp` and `memory` are the same to the end.

The simulator's, by the data sheet (DS39564C):

- TXIF waits for SPEN (`usart` row 4): TXEN sets it (section 16.2.1, note 2). A second word's write clears it at once (row 13):
  it is valid from the second cycle after the write; the emulator cleared it at once for every word, corrected (#11031).
- RCON's RI is 0 after a power-on (`interrupts`, `reset` row 0): 1 (table 3-2).
- DEVID2 reads 0xFF (`tables` row 19): 0x04 (register 19-13, the PIC18F452's ID).
- TRISE keeps the IBF and OBF written (`sfrs` row 27, 0xE7): both are read-only (register 9-1).
- A read of TMR1L or TMR3L by BSF or NEGF does not load the high byte's buffer (`latches` rows 69, 105): it does (section
  11.5, figure 13-2), as MPLAB X has it for TMR0L. MOVWF, CLRF, SETF and MOVFF to the three are the same in both.
- DC is 1 after 0x80 - 0xFF with a borrow (`alu` row 10): no carry comes out of bit 3 when the second operand's complement is
  added, so 0 (section 4.13, the STATUS register's DC, whose text names the subtractions without a borrow).

No difference but in the steps: a skip over a two-word instruction is a step more in MPLAB X, the second word run as a NOP
(`flow` row 40), as section 4.7.1 has it; here the skip's one step leaves both words behind.

Open, neither called wrong:

- RA4 driven to 1 with nothing on it (`ports` row 24): 1 in MPLAB X, 0 here. Its output is open drain (section 9.1), its
  level then the circuit's.
- A holding register never loaded before a write (`tables` row 65): 0x00 in MPLAB X, 0xFF here. Section 5.5 asks for all eight
  to be loaded and does not say.
- GIE lets a pending interrupt in an instruction earlier in MPLAB X (`interrupts`); Timer0's count after a write (`timers` row
  28); TXIF an instruction later (`usart`).
