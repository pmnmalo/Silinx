In short:

- **An instantiated `OBUFT` and `IBUF` on one `inout` pin**, a bidirectional pad written as its two halves, build with the Silinx toolchain on the Spartan-3E: they stopped in
  Place & Route.

In detail:

- **The two halves of a pad (#10900):** in the finished netlist the `OBUFT` takes the `IBUF` (or `IBUFG`) of its pin and becomes one `IOBUF`, as ISE's Map makes them, with its own name
  and settings, and the `IBUF`'s that it does not give. Of two different `IOSTANDARD`s the `OBUFT`'s is kept, with a warning
  (ISE keeps the first written); two different `LOC`s are an error, as in ISE. Both say it at the `IBUF`'s line, in Portuguese too.
