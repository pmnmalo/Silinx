In short:

- **Browser edition, boards it cannot program:** programming the S3E, S3A or S3 Starter, the Mimas V2, the Elbert V2, the
  EDGE Spartan 6, the Papilio One or an Intel DE board from the browser now says it is done from the local server, rather
  than asking for a Digilent device that is not there.

In detail:

- **The browser asks for a Digilent Adept for the Adept boards only (#8494):** `core/usb-program.js` `usbTarget` gives
  the Adept's WebUSB filters only to a Digilent Adept board (djtgcfg's or adepttool's, as `core/bench-usb.js`
  `fpgaUsbIds`), none to a board whose USB the browser does not drive; its Program, Initialize Chain, PROM and capture are
  refused in the console (`this browser does not drive the …'s USB: program it from the local server`), in English and
  Portuguese, as Identify is. A connected Nexys2 can no longer be programmed with an S3E Starter's design.
