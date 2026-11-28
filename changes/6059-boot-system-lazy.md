In short:

- **A faster start:** the System's editor, its simulators and the PIC24 emulator load when a System is first opened or
  simulated, not when the page opens.

In detail:

- **The System's code loaded on first use (#6059, part of #5093):** the Design pane's System row (`design-system.js`) and
  the Processes pane's (`system-processes.js`) import the System's editor (`system-open.js`, with its simulators,
  `core/system-run.js`) when a System is first opened, as the menus already did; the stimulus file's format, its name,
  a new one's text and its reader move as they are to `core/system-stimulus-file.js` (`core/system-stimulus.js`
  re-exports them), so the Simulation Properties no longer bring the emulators (the PIC24's included) into the page's
  start. The page's static closure went from 940 modules to 845, the eager bundle from 4,933 KiB to 4,685 KiB
  minified. Tests: system-stimulus-file (the names as before, the file read and made, no import).
