In detail:

- **The docs and the screenshots around the bench (#6708, part of #6590):** docs/SYSTEMS.md rewritten around the bench:
  a System project's System is its bench (`bench/bench.circ.json`), its board and instrument parts the nodes (a part's
  label the node's id), its cables the links, a part's Properties its node's settings and interfaces, a cable's its
  wiring pin by pin, the Circuit editor's component view; the bench's actions (Check Bench, Simulate Bench, Emulate
  Bench, Implement Bench, Build All, Program All), the Design pane's Bench row, the migration of a System document of
  before and its refusal, its format shown as the bench's. The user guide's Systems and Project modes pages likewise
  (the modes as what the bench may hold, going down from a System refused while the bench holds what the lower mode
  hides), with the screenshots; ARCHITECTURE.md, PROJECT.md and docs/README.md no longer name the System document as
  the System. The screenshots of a System project made again: `system-bench` (the component view, in place of
  `system-editor`), `system-cable` (new: a cable's wiring in its Properties), `system-try`, `system-emulator`, `zynq`.
