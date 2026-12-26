In detail:

- **An `OBUF` and an `IBUF` or `IBUFG` on one pin (#11002)**, Spartan-3E and Spartan-6: `synthesizeVerilog` makes them one `IOBUF` with `T` at 0 (`pad-readers.js`). An input buffer beside an
  `IOBUF` is an error.
