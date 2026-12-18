In detail:

- **Accellera's UVM library, part 1 (#8665):** the Accellera Systems Initiative's UVM reference library (IEEE
  1800.2-2020, `uvm-core` 2020.3.1, Apache-2.0) is pinned (its tag, commit and tarball's SHA-256), downloaded once by the
  local server and checked (`server/uvm-lib.js`, `~/.silinx/uvm/`), served at `/vendor/uvm/` and published with the
  browser edition's site's assets; its licence and NOTICE are in THIRD-PARTY-NOTICES.md, and NOTICE names it. A library's
  sources may be headers (included, never compiled alone) and name the folder their `` `include ``s are read from
  (`incdir`): UVM's are compiled under `uvm/`, `uvm_pkg` with `UVM_NO_DPI`. The test benches that use it come with the
  next parts. Tests: uvm-lib.
