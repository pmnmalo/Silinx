In short:

- Try it remembers the engine you chose (compiled or event-driven) and starts on the event-driven one on a slow device,
  saying why, as the Board Emulator did; it says in the console how each FPGA runs (#8135).

In detail:

- Try it's engine (`web/js/system-emu-side.js` `tryEngine`): the one last chosen in its side panel, remembered for every
  project (the Board Emulator's `silinx.emulator.engine`, #952), else the compiled one, or on a slow device (a phone, a
  tablet, under 4 processor cores or 4 GB of memory) the event-driven one. Each run says in the console how each FPGA
  runs, the display's persistence with a 7-segment display, and why the event-driven engine by default (`engineNotes`,
  the Board Emulator's #2718, #5292), in Portuguese too. Part of #8135
