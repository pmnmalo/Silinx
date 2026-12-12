In detail:

- The UI tests that opened the Board Emulator in passing (the app's reload, bench-signals, csp-styles, dark-contrast,
  device-folder-open, toolbars, top-hierarchy, pmod-signals, pins-check, pins-on-design, design-link) and
  emulator-board-ucf (another board's constraints) open Try it of the project's own device, before engine A is removed;
  a reload comes back to Try it (its `try:` key). emu-prims and emu-xadc stay on the Board Emulator until #8167 and
  #8166. Part of #8051
