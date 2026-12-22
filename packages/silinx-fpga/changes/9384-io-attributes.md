In detail:

- **An attribute given to a whole bus or a pattern (#9384):** `led` or `led[*]` is each of its bits', the last statement on a port
  winning, on the 7-series, ECP5, MachXO2 / MachXO3, Nexus, Gowin and GateMate (it was dropped in silence; on the GateMate nextpnr
  stopped). A pin given to several ports, and a pattern that matches no port, are warnings of Place & Route.
- **7-series, PULLTYPE, DRIVE and SLEW (#9383):** a port's are written in the XDC nextpnr reads, so they reach the bitstream. A drive
  nextpnr does not write is a warning naming the port, as are LVCMOS33's 12 and 16 mA, which its fork writes as 8 and 12 (#9385).
- **src/nextpnr-ports.js (#9384):** `bitConstraints(model, bits, file)`, the constraints by port bit, with the warnings; `nextpnrXdc` takes
  the file's name and returns `warnings` too.
