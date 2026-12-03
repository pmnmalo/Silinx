In short:

- **A faster start:** the page loads about 190 KiB less at start-up; the primitives' simulation libraries load the first time
  a design is checked, simulated or viewed.

In detail:

- **The primitives' libraries loaded on first use (#7107):** the UNISIM, SIMPRIM, Gowin, Lattice and GateMate models
  (packages/silinx-hdl/src/unisim.js and the modules it reaches) out of the start-up bundle: what the page loads at start-up
  imports `primitiveSources` from `core/unisim-lazy.js`, and each path that leads to it awaits `loadPrimitives()` first
  (Check Syntax and the live check, simulation, the schematic viewers, the Board Emulator, the C model, the test bench
  wizard's vectors, the device change's report, the logic analyzer, the browser's build, the labs' checks, ISE's build on
  the server); a call before that says so. The Design pane's `isUnisimPrimitive` reads the UNISIM primitives' names apart
  (`core/unisim-names.js`, packages/silinx-hdl/src/unisim-names.js), which a test keeps equal to the models' own. The
  start-up: 700 → 679 modules, 3,800 → 3,608 KiB (test/boot-size.test.js's budget lowered to 682 and 3,650). Tests:
  unisim-lazy, boot-size, top-hierarchy, hdl-boundary.
