In short:

- The toolchain is the project's: Design Properties' **Toolchain** and Toolchain Settings' **This project** offer the
  toolchains its device has (Silinx, Xilinx ISE, AMD Vivado, Intel Quartus Prime), and the project keeps its own
  programmer and cable. Toolchain Settings' **Installed tools** keep what is this computer's (how ISE runs, the
  programmers found), and it lists the families each toolchain implements.

In detail:

- **The toolchain and the programmer belong to the project's device (#6800):** the global *Execution mode* mixed the
  toolchain (the Silinx toolchain or ISE) with how ISE runs, and was the toolchain of every project with none of its own.
  Now `~/.silinx/config.json`'s `mode` is how ISE runs (local, docker, ssh) alone; what the old mode chose and the old
  global programmer are `legacy` (`server/toolchain.js` `migrateConfig`), the defaults of a project from before, so it
  builds and programs as it did. `core/family-profile.js` `projectToolchain`, `programmersFor` and `supportedFamilies`
  say a project's toolchain, the programmers of its board or family and the families of each toolchain; a family of
  ISE's the Silinx toolchain does not implement (the Spartan-3, the Virtex-5…) has XST alone. A project's
  `programmer: { tool, cable }` comes after the request's and before the board's (`server/programmer.js`
  `resolveOptions`). Toolchain Settings is `web/js/toolchain-dialog.js`: This project (the toolchain, its status, the
  programmer and cable; a hint with no project), Installed tools, Supported devices; the browser edition's says it runs
  the Silinx toolchain alone. Design Properties' *Synthesis Tool* is *Toolchain*. MCP: `set_design_properties`
  `toolchain` (synth_tool's other name), `set_process_properties` `programmer_tool` and `cable`, `toolchain_info`
  `project` (its device's toolchains, its own, its programmer) and the families of each toolchain. A change asked in the
  old form (`PUT /api/toolchain` with mode silinx, open.iseMode, programmer) is still understood. Tests: toolchains,
  toolchain-migrate, mcp-toolchain, programmer, the UI's toolchain-settings and open-toolchain, in Portuguese.
