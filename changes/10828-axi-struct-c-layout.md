In short:

- **Silinx HLS: an array of structs of integers on an AXI master is where C has it in memory**, its padding included. The module read and
  wrote other bytes than the processor's program: a `short` after a `char` a byte too soon, structs of 12 bytes 16 apart.
  **A program that relied on the old layout has to change**: it reads and writes the array as C declares it. A struct whose size is not a
  power of 2 bytes takes a few more cycles and more logic: 16 structs of three `int` are read in 46 cycles, not 38, written in 48, not 43,
  and copied in 57, not 48, with about a third more LUTs. A member more, to 16 bytes, keeps it as fast and as small as before.

In detail:

- **A struct of integers on `m_axi` (#10828)**, an `hls::vector` of them too, is a word laid out as C's (`offsetof`, `sizeof`). When its size
  is a power of 2 bytes, in as many cycles as before; when it is not, 12, 20 or 24 bytes, it may lie in two beats of the bus, and the
  master takes a second access for it. One over 128 bytes, AXI's widest bus, has its members read and written one by one, and a warning
  says so. `AGGREGATE compact=bit` or `byte` still packs it.
