In short:

- **Every picture of the guide shows the app as it is now:** the README's and the guide's screenshots (the IDE, the
  editors, Try it on a board, simulation, implementation, labs, exercises, versions…) show the Design, Simulate and
  Implement tasks, no Emulate task, and the Design pane's device folders.

In detail:

- **The documentation's other screenshots made again in today's interface (#8341):** after the bench's and the
  processor boards' (#8337), the 25 taken before #8051 (hero, new-project, hdl, schematic, asm, algebra, circuit,
  try-it, simulation, emulator-basys2, emulator-nexys3, emulator-icebreaker, emulator-basys3, share, implement-nexys2,
  implement-icebreaker, fpga-view, analog, petri, hls-report, verify, logic-analyzer, lab, grading, versions), their
  names kept. `scripts/docs-screenshots.mjs` opens a file in the device's folder (basys2/src/…, #6906), holds the
  breadboard's button until four LEDs are lit (try-it), zooms emulator-nexys3 in on its VGA monitor (now under its
  board) and folds grading's console once its run's last message has come.
