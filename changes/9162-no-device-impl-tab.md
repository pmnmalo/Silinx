In short:

- **A project with no device (a Circuit project):** its Implementation tab says to place an FPGA on the bench to
  implement or program it, no longer "No top module is set" with a Set Top Module… that could not help.

In detail:

- **The Implementation tab of a project with no device on its bench (#9162):** the reason the menus' flow items give
  (`noFlowReason`, "Place an FPGA on the bench to implement or program it"), with no Set Top Module… button
  (`web/js/processes.js`); docs/UI-GUIDELINES.md says it; a UI test, in Portuguese too.
