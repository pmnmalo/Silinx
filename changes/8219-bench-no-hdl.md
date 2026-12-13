In short:

- **The bench has no target language:** a drawing of the bench (every drawing of a Circuit project) has no HDL file
  and no language badge any more; it runs by its own engine, and Try it is its simulation. A project made before opens
  with its bench's generated HDL files removed, a console line for each.
- **traffic-circuit and lock-circuit** have no HDL files nor HDL test benches: their checks are Try it runs of their
  benches.

In detail:

- **No HDL file for a module of the bench (#8219's phase 3, the maintainer's D2, D3, D4):** `core/bench-hdl.js` says
  which drawings are the bench's; `core/drawing-sync.js` makes and checks no HDL file for them (New Source, the wizards,
  `write_file`, a drawing's save, the drawings' check), and the page makes none either (`adoptDrawnHdl`, no clash said
  for them). Their HDL is made in memory where a flow reads it (Check Syntax, the chips, KiCad's parts, an example's
  module bench). `rename_module` and the Rename dialog rename such a drawing alone (`core/rename-module.js`: the
  project's modules include its drawings with no HDL file); the Command Palette lists the bench's drawings. A circuit
  holding a circuit of the bench gets its HDL made a round each, the drawings' modules set as parts (`core/drawn-sources.js`
  and the page's compile); a composition's rows (an ADD8 placed on a bench's schematic) shown from that HDL, with no
  language badge; a bench drawing's tab shows no HDL beside it; New Source's Test Bench lists no module of the bench,
  and says why.
- **A bench's drawing has no HDL test bench:** the Test Bench Wizard and New Source's Test Bench refuse a drawing's
  module of the bench, saying why, in the interface and the MCP server (`test_bench_wizard`, `new_source`), in English
  and Portuguese; a hand-written HDL module of the bench keeps its test bench.
- **The flows on a bench's drawing:** `implement_in` finds a chip's drawing by its path (its module has no HDL file);
  `convert_module` of a bench drawing's module says which drawing makes it; a circuit's KiCad parts and part packages
  are set for its HDL made in memory (`core/circuit-kicad.js` `useKicadParts`); a drawing of the bench moved into a
  device gets its file there (`core/module-moves.js`: an FPGA's HDL, a microcontroller's code, said); its row's menu is a
  module's (View RTL Schematic, Check Syntax, Verify, the moves); a circuit holding its own module is still refused by
  its Check, of the part (`core/drawn-sources.js`, `core/circuit-check.js`).
- **A project of before opened** (`core/bench-hdl-migrate.js`, the last step of `core/project-open.js`): its version kept,
  its bench's drawings' HDL files removed and their drawings unlinked, a line each; one changed outside Silinx or with
  no silinx-sync line removed with a WARNING (its text in the version); an HDL test bench of the bench that instantiates
  one of those drawings' modules left out of the project with a WARNING, its file kept; a hand-written HDL module and
  its test bench kept.
- **The Circuit examples:** traffic-circuit and lock-circuit lose their generated `.vhd` files and their test benches,
  `sim/tb_crossing.vhd` and `sim/tb_safe.vhd`; `test/circuit-examples.test.js` runs each bench by `try_it` with the test
  bench's stimuli and checks the same lamps and LEDs at each step.
