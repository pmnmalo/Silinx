# MPLAB X's simulator as the PIC16F628A's oracle (#10878)

The PIC16F628A's own programs, as the PIC16F877A's ([its README](../pic16-mplab/README.md), whose rows, comparison and
steps are the same). The traces are MPLAB X 6.35.1's (2026-12-26); what is known to differ is in `known.txt`, each with its
reason, and any other difference fails.

- `src/<name>.asm`: `banks`, `comparators`, `eeprom`, `flow`, `ports`, `pwm`, `sfrs` (MIT, no Microchip code). `alu`,
  `interrupts`, `timers` and `usart` are the PIC16F877A's, run on this chip too.
- Every program has the same configuration word, 0x3F18: the internal oscillator, RA5 a pin, the watchdog, the brown-out
  reset and low-voltage programming off.
- `traces/<name>.trace`: MPLAB X's reference traces, made on a computer with MPLAB X, never in CI:

```bash
node scripts/pic16-mplab-traces.mjs --chip PIC16F628A
```

CMCON is never watched: a read of it ends the change CMIF waits for. The EEPROM's write is begun, not followed to its end.
What the traces are to settle: how soon CMIF is set after a change of CMCON (`comparators`), PORTA's comparator inputs
read as 0 (`ports`), the PWM's edges on RB3 against TMR2 (`pwm`).

## What MPLAB X 6.35.1 gave

11 programs, 571 instructions; `alu`, `comparators`, `eeprom`, `flow` and `pwm` are the same to the end.

The simulator's, by the data sheet:

- PORTA's pins that are comparator inputs read 1 (`ports` row 5, 0xDF): they read as 0 (DS40044G section 5.1).
- The USART's TXIF waits for SPEN and TRMT stays 1 (`usart` row 5), as on the PIC16F877A: DS40044G section 12.2.1.
- An address with no memory (0x150, 0x1A0) keeps what is written there (`banks` row 10): it reads as 0 (DS40044G figure 4-2).

Open, neither called wrong: PCON's BOR after a power-on, 0 in MPLAB X, 1 here (`sfrs` row 0), which the data sheet says is
unknown; Timer0's first count after a write of OPTION_REG, as the PIC16F877A's.
