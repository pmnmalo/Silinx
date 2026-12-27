In detail:

- **@silinx/xc16's build scripts on Windows (#11242):** `gen-runtime.mjs` imports silinx-pic24's modules by their file URLs, not by
  a bare path (D:\…), which Node refuses there; `config.mjs`, `devices.mjs` and `gen-fields-program.mjs` know there too that they are
  the program run, and the others find their own folder. The files they write are the same. The checks of these two faults read the
  packages' folders too, `build/` among them: the second one's patterns matched no file of a package.
