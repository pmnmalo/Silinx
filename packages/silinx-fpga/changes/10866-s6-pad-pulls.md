In short:

- **Spartan-6:** a `PULLUP`, `PULLDOWN` or `KEEPER` in the UCF on an output is no longer dropped without a word: it is in the bitstream, and a warning
  says that on an output that always drives it has no effect.

In detail:

- **A pull on any Spartan-6 pad is in the bitstream (#10866).** It was read for an input only. On a plain output, which always drives, the design worked
  the same; the warning is ISE's (`y: PULLUP on an output that always drives has no effect (PhysDesignRules:781)`). The bits of a pull, and of the
  input's standard, on a bidirectional or tri-state pin are ISE's too, and a tri-state output's own setting is no longer an unknown one:
  ready for when such a pin routes (#10755). Measured on every pad of the XC6SLX16. The Spartan-3E had them all.
  Tests: s6-pad-drives.
