In short:

- The RP2350 DMA's pacing timers.

In detail:

- **The DMA's pacing timers (#9144):** TIMER0-3 (0x440-0x44c: X, Y) pace the channels of TREQ_SEL 0x3b-0x3e, each a
  pulse at X / Y of clk_sys's rate (none while X or Y is 0), counted by the channels it paces as the PWM's wraps, a
  transfer each at its time.
