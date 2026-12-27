In detail:

- **The build's scripts on Windows (#11242):** `gen-runtime.mjs` imported silinx-pic24's modules by a bare path (D:\…), which Node
  refuses there, and `config.mjs`, `devices.mjs` and `gen-fields-program.mjs`, run as programs, did nothing. The files they write are
  the same.
