In short:

- **Memories of 16 and 18 bits on the Gowin:** their unused address bits are now tied to 1, as nextpnr's authors found that some block
  RAMs of real Tang Primer 20K boards give wrong data with them at 0. stopwatch-fpga has such a memory on its six Gowin boards. Not tried on
  a real board by Silinx.

In detail:

- **The Gowin block RAMs' unused address bits at 1 (Fixes #10551):** AD2 and AD3 of a port of 16 or 18 bits, and ADA4 of an SDPB's write port
  of 32 or 36, on every Gowin board; corrected in nextpnr after the version Silinx uses, and done meanwhile in the netlist Silinx gives it
  (silinx-fpga's `gowin-unused-address.js`). The design is the same in simulation; no real board was tried.
