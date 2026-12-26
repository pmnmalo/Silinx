In detail:

- **A pad's settings given in the source or by the UCF's `INST` (#10901):** on the Spartan-3E and the Spartan-6 they join the constraints' model before the UCF's `NET` statements (`pad-settings.js`), so
  Map, Place & Route, the bank check and the bitstream read what ISE gives the pad; each value that another replaces is a warning.
