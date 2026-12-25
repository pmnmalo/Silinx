In short:

- **An `OBUFT` or an `IOBUF` beside `assign y = e2 ? 1'bz : b;` on the same net is refused**, with both lines, as in ISE; the build stopped later, with no line. Write every
  driver of the bus in the language, or keep the one buffer and choose its input and its enable.

In detail:

- **A primitive with an enable beside a tri-state driver of the language (#10838):** the "Multi-source" error (XST's Xst:528), in either order, in VHDL and in Verilog. A driver
  that is always `Z`, a pull, two drivers in the language and a test bench's stay accepted.
