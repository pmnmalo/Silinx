In short:

- In Portuguese, Git's Changes… window says a file is "em conflito" again, not "em conflict".

In detail:

- **A file in conflict in Portuguese (#7869):** the pattern that translates a sub-circuit's device's place on its row,
  (Arduino Uno, in U1) (#7716), took git's (in conflict) for a place and made it (em conflict); it leaves it to git's
  own now. The emu-xc7 UI test follows main: the Tasks interface's device row names the board, its device its meta
  (#7660), and its menu has Try it after Emulate (#7785).
