In detail:

- **The names of a VHDL block or a generate in a constraints file (#11325, #11603):** `withNetlistNames` finds a signal of one with no label (`s`), as ISE has it, and a block's instance with none (`u`), from the netlist's `labels` (Yosys's attribute `scope_labels`). A clock's net, a register or an I/O buffer that several have is a warning that lists them. nextpnr reads the netlist without that attribute (`withoutLabels`): its routed design is the same as before. Tests: constraint-paths, lang-vhdl-block-names.
