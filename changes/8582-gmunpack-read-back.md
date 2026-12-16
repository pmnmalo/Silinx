In detail:

- **The GateMate's bitstream read back past gmunpack's trap (#8582):** Project Peppercorn's gmunpack (v1.13, in
  `@yowasp/nextpnr-himbaechel-gatemate` 0.11.825) reads about 7 KB past the end of every tile's configuration block. Its
  `data_to_config` gives `data_bytes_to_array` a count of bits times 8 where that function takes a count of bytes. The reading
  stays right, but when a block lies at the end of WebAssembly's memory, gmunpack traps with "memory access out of bounds".
  This happened on pong-fpga's bitstream on the GateMate EVB. The bitstream itself, gmpack's, is sound: Silinx's flow does not
  use gmunpack. The tests' read back and the GateMate measurement (`scripts/gatemate-measure.mjs`'s new `gmunpackRead`) now
  read such a bitstream again with the heap shifted (a longer name for the output file). They check the same configuration,
  and throw any other error, or the trap at every shift.
