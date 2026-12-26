# MPLAB X's simulator as the PIC16F628A's oracle (#10878)

The PIC16F628A's own programs, as the PIC16F877A's ([its README](../pic16-mplab/README.md), whose rows, comparison and
steps are the same). **No reference trace has been made yet:** until a program has one its comparison is skipped, and the
chip is checked against its data sheet (DS40044G) only.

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
