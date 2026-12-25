In short:

- **Silinx HLS: vectors of `float` or `double` over an AXI master are read and written whole**, not an element at a time, where that
  takes fewer cycles: 16 vectors of 16 `float` are copied in 48 cycles, not 289. The ports are the same.

In detail:

- **An `m_axi` argument of `hls::vector` of floating point numbers (#2454)** is one memory of whole vectors when the design made so
  takes a tenth fewer cycles, with no longer path in a cycle; it was a memory of elements, each access one or two of them. An
  argument written in part only, or whose vector is not a power of 2 bytes, or is over 1024 bits, stays by its elements; so do
  those of a `DATAFLOW` process, and a loop that sums a vector's elements. It takes more LUTs: on an Artix-7, 16 vectors copied,
  9 % more with 4 `float`, 26 % with 16.
