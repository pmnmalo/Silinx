In short:

- **A pin driven by an instantiated `OBUFT` or `IOBUF` and also read directly** (`OBUFT x (.I(a), .T(t), .O(io)); assign r = io;`) builds with the Silinx toolchain on the
  Spartan-3E: what reads it gets the pad's input buffer. It stopped in Place & Route with nextpnr's own message.
- **A pin with an instantiated `IBUF` or `IBUFG` that something else reads too** is refused at the buffer's line, as ISE does: read the buffer's output.

In detail:

- **The readers of a pad's pin (#10882):** a step on the finished netlist, only when it has such a pin: an `OBUFT` becomes an `IOBUF` of
  the same name, parameters and attributes, the readers take the `IOBUF`'s `O`, used by the design or not, and an output that copies the pin
  gets its `OBUF`; the reports and the post-synthesis model are of that netlist. ISE leaves the reader with no source when the `IOBUF`'s
  `O` is used too. The Spartan-6's netlist is corrected too; its tri-state pads do not route yet (#10755).
- "Port \<a\> has illegal connections. This port is connected to an input buffer (x, IBUF) and other components: read the output of the buffer (line 2)", in Portuguese too, for
  a second reader or a second input buffer on the pin; nextpnr's "Top-level port 'a' driving illegal port …" before.
