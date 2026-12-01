In short:

- Changing a Board project's mode up to System makes its bench at once (`bench/bench.circ.json`, its board on it), with
  no System document. A Circuit project goes up to Board first, then to System. Set as Top Module on a System document
  no longer turns a Board project into a System project: Design Properties' Project Mode does.

In detail:

- **Change Mode up to System makes the bench (#6714, part of #6590):** Board → System (Design Properties' Project
  Mode, Project ▸ Change Mode…, the MCP's `set_design_properties` mode) wrote a `<name>.sys.json` that the project's
  migration (#6477) turned into its bench only when it opened again. It now writes `bench/bench.circ.json` directly
  (`core/mode-change.js` on `core/bench-migrate.js` `migrateToBench`): the board's part labelled with the node's id
  (`fpga`), carrying its top module, variant, constraints, language and PS program; its line says "its bench
  bench/bench.circ.json made, its board on it as the node fpga". A board with no bench part yet (an Arty S7…) keeps
  its System document, said ("…written, no bench: its board arty-s7 has no bench part yet"). Circuit → System is
  refused, said: a bench holds boards, not a Circuit project's drawings (before, its design node was dropped by the
  migration); Board first, then System.
- **Set as Top Module on a System document refused outside a System project (#6714):** the Files view's Set as Top
  Module on a `.sys.json` of an FPGA project and the MCP's `set_top` with one made the project a System project
  through a document; both now say that a System project's top is its bench, made by Design Properties' Project Mode
  (`set_design_properties` mode system), and change nothing (`core/system-top.js` `systemTopRefusal`). In a System
  project, `set_top` with its bench says "its System bench/bench.circ.json its top." (its `made` field gone).
