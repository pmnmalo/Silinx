In detail:

- **A pin driven by the design's own `OBUFT` or `IOBUF` and read directly (#10882)**, Spartan-3E and Spartan-6: `synthesizeVerilog` gives its readers the pad's input buffer (`pad-readers.js`; the
  result's `pads`), an `OBUFT` made an `IOBUF`. A pin with an `IBUF` or `IBUFG` and another reader is an error, with the instance's line when `input.instances` has it.
