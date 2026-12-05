In detail:

- **Two UI tests brought up to date with the project model (#7271):** design-system-groups' Design pane by node no
  longer expects the sketch Silinx made for a microcontroller's drawing (none since #7197); versions' Remove from
  Project waits for the row's menu, which the Design pane now loads on the first right-click (#7198), and its restore of
  the version taken before the remove writes the bench too (the remove left no module, so the top and the bench's
  FPGA module were cleared, #6834).
