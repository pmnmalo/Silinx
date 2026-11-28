In detail:

- **The constraints formats' registry (#6070):** src/constraints-formats.js, exported by parts.js: `CONSTRAINTS_FORMATS`
  (the UCF, PCF, LPF, CST, CCF, XDC and QSF: each one's id, extension, label, the command that places a port, the
  keywords of an I/O standard, a drive and a slew, and the bus names it writes) and `constraintsFormat(id)`. Data only.
