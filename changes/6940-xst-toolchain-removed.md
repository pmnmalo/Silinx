In short:

- XST (Xilinx ISE) is no longer a toolchain of Silinx's: the Spartan-3E and Spartan-6 projects build with the Silinx
  toolchain alone, and Design Properties and Toolchain Settings offer no XST. A project that chose XST opens on the Silinx
  toolchain, the console saying so.
- The Spartan-3, Spartan-3A, Virtex-4/5/6 and the other parts only XST implemented are for design and simulation now,
  with no implementation.

In detail:

- **XST out of the toolchain choice (#6940):** the maintainer's decision, "we only use the Silinx toolchain". A device's
  toolchains (core/family-profile.js `toolchainsFor`) are the Silinx toolchain's alone for the Xilinx ISE families (AMD
  Vivado's and Intel Quartus Prime's as before); `projectToolchain` takes a project's `synthTool: "xst"`, or none and the
  old global ISE mode (`legacy.toolchain: "ise"`), as the Silinx toolchain's. A project that chose XST opens with the console's
  note (`retiredToolchainNote`; project_info's `note`), no warning; its file keeps its old field until Design Properties writes
  it. A part of an ISE family the Silinx toolchain does not implement (`iseOnlyDevice`: the Spartan-3, the Spartan-3A, the
  Virtex-4/5/6, the Spartan-6's -T parts) has no implementation: its Processes are an experimental family's (no flow, the
  UCF its constraints), and Implement, run_process and set_design_properties say why (`iseOnlyMessage`). The server's
  implement route and the MCP's run_process and set_design_properties take no `ise` / `xst` (their schemas: silinx, vivado,
  quartus); the browser edition's "XST needs Xilinx ISE" refusal is gone. Kept: the ISE flow as the tests' oracle
  (server/ise.js, the nightly ISE tests, check:open-flow, the Quality comparison), the ISE project export and import, iMPACT,
  a device's description built from the user's ISE, and Toolchain Settings' Installed tools (#6940's next phase). The
  Mimas V2's flash .bin, which the ISE flow alone wrote, is #6956. Tests: toolchains (every part of the device database
  against the rule written out, the ISE-only parts, the note), tool-descriptors, mcp-toolchain (project_info's note,
  run_process refused on a Spartan-3), mcp-settings, mcp-xc7, mcp-intel, mcp-ecp5, mcp-gowin, mcp-gatemate, mcp-machxo2,
  mcp-mode, vivado, http-errors, open-toolchain (an XST project and the old ISE mode start the Silinx toolchain, which they
  did not before; one run at a time), server-api, git-trust, mcp-transfer and mcp-collab (the untrusted project's refusal now
  programming's), ise-flow (the oracle's flow started directly, no longer through the route), UI toolchain-settings, UI
  xst-retired (new, English and Portuguese), UI editing, projects, project-rename, open-toolchain, standalone, app, capture.
  Removed with what only ISE's tree had: UI synth-open (the open synthesis beside XST; also from CI's UI smoke test), UI
  open-toolchain's model that needs ISE, and test/mcp-vendor-flash.test.js (#6956 brings it back on the Silinx toolchain).
- **The release zip's test:** its open synthesis in an ISE mode (test/release/release.test.js) is gone with ISE's tree;
  scripts/test-browsers.mjs no longer names the UI synth-open.
- **UI project-dialogs-reload:** its Process Properties case read silinx.json right after the project in memory changed, before
  the save had written it on a loaded CI runner (#6958's related-tests): it reads the file once the save is there.
