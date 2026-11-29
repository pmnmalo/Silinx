In short:

- **A System's SPI and I²C links no longer slow down a long run:** decoding their traffic takes time in proportion to it.

In detail:

- **The SPI decoder and the I²C bus's wired AND, a cursor per line (#6246):** `core/system-decode.js` read a line's level
  at each edge by scanning its changes from the start, O(edges × changes), on every slice of Simulate System and every
  frame of the System Emulator (16 000 bytes: 9 s). Each line now has a cursor, as the times only increase.
  `test/system-decode.test.js`: the decoders against the scan from the start on random buses (each mode, SS raised now and
  then), and 16 000 bytes in under 2 s.
