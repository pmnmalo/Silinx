In detail:

- **An `OBUFT` and an `IBUF` or `IBUFG` on one pin (#10900)**, Spartan-3E and Spartan-6: `synthesizeVerilog` makes them one `IOBUF` (`pad-readers.js`; the result's `pads` has the buffer taken in
  `input`). Two different `IOSTANDARD`s are a warning, the `OBUFT`'s kept; two `LOC`s are an error.
