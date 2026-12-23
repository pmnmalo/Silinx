In short:

- The logic analyzer works in a design with a port named `tck`, `sel`, `capture`, `shift`, `tdi` or `tdo`.

In detail:

- **The logic analyzer's wrapper has nets of its own names (#10097):** its nets of the JTAG block were named `tck`, `sel`,
  `capture`, `shift`, `tdi` and `tdo`, and a port of the design with one of those names became the same net, with two drivers:
  Implement stopped on it. They are `silinx_tck`, `silinx_sel`… now (core/ila-insert.js), and so `timing.txt` names JTAG's clock.
  The console leaves out that clock's pair alone: a design's own clock named `tck` is said as any other when it is not timed
  against another.
