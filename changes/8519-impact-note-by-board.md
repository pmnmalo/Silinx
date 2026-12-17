In short:

- **Programming from the browser:** iMPACT's note now fits the board: the Digilent Adept's for a Basys2 or Nexys2, the
  FTDI chip's for a Basys 3, an iCEBreaker or a ULX3S, the OrangeCrab's DFU, and for a board the browser does not drive,
  that it is programmed from the local server; in Portuguese too.

In detail:

- **iMPACT's note in the browser edition by the board's USB (#8519):** `core/usb-program-note.js` browserProgramNote, by
  `core/usb-program.js` (usbOf, adeptBoard, notDrivenText): its chip, its Windows driver and its udev rule's vendor
  (1443, 0403, 1209), the PROM only for an Adept's; a line each, translated (web/js/i18n-circuit.js).
