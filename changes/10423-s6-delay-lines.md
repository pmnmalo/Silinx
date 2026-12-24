In short:

- **Spartan-6 delay lines:** a delay line of 17 to 32 cycles, several bits wide, is implemented; Place & Route never ended on some and
  refused others.

In detail:

- **Delay lines on the Spartan-6 (#10423):** Place & Route ties the constants of shift registers side by side as ISE does, where they do not
  fit in their switch box's wires. A routing that would never end is stopped after 300 rounds, with a message that says what to try.
