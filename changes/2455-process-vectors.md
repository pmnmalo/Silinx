In short:

- **Silinx HLS: a DATAFLOW process reads and writes a whole `hls::vector` an access on an AXI master**: AMD's example
  `using_fifos` takes 69 cycles, not 566.

In detail:

- **Vectors in a region's processes (#2455)**: a process took an element an access, 16 cycles a vector of 16 `int`, though the bus
  brings the vector in one beat. It is one word now, of integers or of floating point numbers, under the rule of any other function: where the
  design takes a tenth fewer cycles, with the same ports. A vector written in part stays by its elements.
- A run that accesses no vector may take one cycle more for it.
