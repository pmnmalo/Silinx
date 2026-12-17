In detail:

- **The schematic corpus's synthesis checked by the unit tests (#8819):** `test/schematic-corpus/expected.json`'s
  synthesis and flow had gone stale, unnoticed, while only `npm run test:schematics` ran them. The synthesis warnings
  now shorten Yosys's internal names that begin with a source's name and line (`$tristate_syn.v:14$5`) as they did
  the older ones (`synthWarning`, test/schematic-corpus/lib.mjs). The corpus's flow gets its nextpnr engine again
  (`io.nextpnr`: every flow had failed with "the nextpnr engine is not available here"). Re-recorded, each checked:
  `bus_bitnames` synthesizes (its VHDL the same as its reference, the same netlist) and builds on all four parts; `arith`
  takes 11 LUTs instead of 20 (its netlist simulated against its RTL, the reference's 11 too); `tap_reversed`, a tap
  with its MSB below its LSB, fails its synthesis with the error its HDL stage already gives (#1692). A new test file,
  `test/schematic-corpus-synth.test.js` (about 2½ minutes), runs every committed schematic's synthesis against
  `expected.json`: its status, size and exact warnings.
