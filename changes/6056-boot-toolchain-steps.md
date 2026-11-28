In short:

- **A faster start:** the page no longer loads the whole Silinx toolchain when it opens, only when a design is
  synthesized or implemented (about 500 KiB less to load and run at start-up).

In detail:

- **Start-up without the toolchain's flows (#6056, part of #5093):** `core/family-profile.js` took the open back ends'
  step and part lists from silinx-fpga's index, and `core/compiled-sim.js` its `scriptTopError`, which brought the whole
  toolchain into the page's start (117 modules). Both now import the package's light entry (`parts.js`). The page's
  static closure went from 940 modules to 823, the eager bundle from 4,933 KiB to 4,431 KiB minified (1,656 to
  1,467 KiB gzip). `scripts/boot-size.mjs` measures it (`--why <file>`: the chain from app.js; `--top N`: the
  largest modules) and `test/boot-size.test.js` holds it under a budget (a repository-wide check).
