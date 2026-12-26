# MPLAB X's simulator as the PIC18F452's oracle (#10878)

MPLAB X's simulator is to be `silinx-pic24/pic18`'s oracle, as it is the PIC24's ([its README](../pic24-mplab/README.md),
#5483). **No reference trace has been made yet:** until a program has one its comparison is skipped, and the emulator is
checked against the data sheet (DS39564C) only.

- `src/<name>.asm`: Silinx's own test programs (MIT, no Microchip code): `alu`, `ccp`, `flow`, `interrupts`, `memory`,
  `ports`, `reset`, `sfrs`, `tables`, `timers`, `usart`: every instruction but SLEEP. `watch` names the registers a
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
- `timers` loads a 16-bit timer's low byte with MOVFF, not MOVWF, because of an open fault of the emulator (#10948).

What the traces are to settle: how many instructions run after GIE lets a pending interrupt in (`interrupts`), an address
that holds nothing (`memory`), the holding registers after a write (`tables`), the timers' count after a write (`timers`).
