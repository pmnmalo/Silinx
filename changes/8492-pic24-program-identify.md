In short:

- **The Explorer 16/32 programmed from Silinx:** Program and Program All load a PIC24's `.hex` through the board's PKOB4
  with MPLAB IPE's command line (`ipecmd`), installed with MPLAB X; without it, or in the browser edition, the `.hex` is
  offered to load with MPLAB IPE. **Identify** tells two Explorers apart: Show Sign restarts the chosen board's program.

In detail:

- **A PIC24 programmed by MPLAB IPE's ipecmd (#8492):** `core/pic24-program.js` (ipecmd's arguments: the PKOB4 picked by
  its USB serial number, `-TPPKOB4 -TS<serial> -P24FJ1024GB610 -M -F<hex> -Y -OL`; its lines read back, its errors said
  with what to do), `server/pic24-program.js` (config.json's `paths.ipecmd`, the PATH's, or the newest MPLAB X install
  folder's; never installed by Silinx), Program All, Program and the MCP's `program_board` with `device`; the refusal "a
  PIC24 is not programmed by Silinx yet" lifted, the Implement tree's Program enabled; `toolchain_info` says whether ipecmd
  is there. The Explorer's board is matched by its PKOB4: Microchip's vendor id, any product but its MCP2221A USB-UART's
  (00dd). Tests: `test/pic24-program-server.test.js` (an ipecmd stand-in that logs its arguments), UI
  `test/ui/pic24-program.test.js`, in Portuguese too.
- **The Explorer 16/32's Identify sign (#8492):** its PKOB4, picked by its serial number, holds the PIC24 in reset while
  ipecmd reads its id, then releases it (`-OL`): its program starts again, its LEDs and LCD with it; its flash untouched;
  the dialog says so; the MCP's `program_board` `identify`. No ipecmd: refused, said.
- **No PKOB4 from a browser (#8492):** its protocol is Microchip's own and not published (its CMSIS-DAP mode serves AVR
  and SAM parts, not a PIC24's ICSP), so the browser edition refuses its Program and Identify, said, and offers the
  `.hex` for MPLAB IPE.
