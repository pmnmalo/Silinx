In short:

- **Silinx HLS: an `hls::vector` over an AXI master has a bus as wide as the vector**, as in Vitis HLS:
  `hls::vector<float, 16>` on `m_axi` now has 512 data bits, not 32. If you use the module of such a design, generate its
  HDL again and connect the wider `WDATA`, `WSTRB` and `RDATA`; an argument declared as an array of `float` keeps 32 bits.

In detail:

- **An `m_axi` argument of `hls::vector` whose elements are a memory of their own (#2454)**, floating point ones and those
  a `DATAFLOW` process reads or writes: the bus takes the vector's width, rounded up to a power of 2, 1024 bits at most; it
  had one element's. A design may take up to 3 cycles more, and most take fewer; it takes more LUTs (on an Artix-7, 20 %
  more for AMD's `using_fifos`, 4 to 16 % for a small design with 4 `float`, 58 to 65 % with 16). An argument declared an
  array of the elements (`float a[N * 16]`) keeps 32 bits. Vectors of integers in one memory of wide words had this width
  already.
