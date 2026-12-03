In short:

- The Design Summary names the project's own toolchain before any build (the Silinx toolchain, AMD Vivado or Intel Quartus
  Prime) and its tip no longer says synthesis needs Xilinx ISE.

In detail:

- **ISE's process tree gone (#6940):** with XST no toolchain, no project reached it: core/tool-descriptors.js loses the
  `ISE` descriptor (its steps, reports and tree, "Synthesize - XST" and "Synthesize - Yosys (open)", the open synthesis
  in the browser beside it), `TOOLS` is the Silinx toolchain's, and `toolOf` is the Silinx toolchain's back end for every
  Xilinx ISE family it implements. web/js/implement.js loses that open synthesis (`synthOpen`) and Implement's "Xilinx ISE
  toolchain not available" branch; a simulation model not generated yet no longer checks ISE before offering to generate
  it (an AMD Vivado or Intel Quartus Prime run says itself when its tool is missing); the MCP's run_process takes its
  processes' steps from the Silinx toolchain's tree (the same). The Design Summary's Product Version is the project's
  toolchain before any build (it said Xilinx ISE 14.7 flow), and an Intel device's tip says Intel Quartus Prime Lite (it
  said Xilinx ISE 14.7 was needed); an old build's ISE reports still read as ISE's. Translations: the Quartus tip; the
  open synthesis's and the ISE model's gone. Tests: tool-descriptors (no ISE descriptor, no open synthesis in any tree),
  messages, app-modules, UI summary-tip (new, English and Portuguese).
- **Design Properties' Toolchain on a new device (#6940's first phase):** it kept the project's toolchain of the old
  device (the Silinx toolchain) where the new device offers it beside its own default, so a Spartan-3E project moved to a
  Cyclone V or an Artix-7 board stayed on the Silinx toolchain instead of Intel Quartus Prime or AMD Vivado: it keeps the
  project's own choice only, as before (web/js/wizards.js). Tests: UI intel-boards and xc7-boards (they failed on main),
  constraints-formats.
