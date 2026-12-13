In detail:

- **The bench's circuits' UI test without a bench HDL file (#8219):** `test/ui/circuit-subcircuit-devices.test.js` (#7716)
  gave the bench's circuit `src/probe.circ.json` a generated `src/probe.vhd` as projects of before did, which the open
  migration now removes with its WARNING (no silinx-sync line: the text kept in a version). The bench's circuit has no HDL
  file now; the Library's keeps its own. The migration stays `test/bench-hdl.test.js`'s.
