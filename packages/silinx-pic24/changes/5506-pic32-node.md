In detail:

- **The PIC32MX360F512L as a node of a simulation (#5506):** `Pic32Node` runs its `.hex` to a time in ps with the inputs'
  changes at their own cycles, and gives its pins' changes, the pull-ups' among them; its time follows the system clock as the
  program changes it. The time asleep with nothing to come passes at once, and a program whose exception handler fails is
  said once and leaves the watchdog running.
