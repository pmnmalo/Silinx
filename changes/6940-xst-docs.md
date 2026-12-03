In short:

- The guide and the README no longer present Xilinx ISE as a toolchain: the Silinx toolchain builds the Xilinx boards,
  AMD Vivado and Intel Quartus Prime theirs, and ISE only builds a device's description and runs iMPACT.

In detail:

- **The docs after XST (#6940):** docs/user/en/toolchains.md's first section is the Silinx toolchain's (a project that
  chose XST builds with it; a device only XST implemented is for design and simulation), and ISE's Docker kit is under
  "Xilinx ISE: a device's description, iMPACT"; boards.md's table and its last section, faq.md, features.md,
  getting-started.md (Way 2 and the tools to install), projects.md (an imported project waits for the trust before AMD
  Vivado, Intel Quartus Prime and programming), what-is-silinx.md, the guide's README, examples.md, ai-mcp.md and
  verifying.md (the Static Timing Report the Silinx toolchain's or AMD Vivado's), circuits-reference.md; the README;
  docs/PROJECT.md (`synthTool`: `xst` read as the Silinx toolchain's), docs/ARCHITECTURE.md, docs/DEVELOPMENT.md and
  ONBOARDING.md (ISE the tests' oracle). Kept: the ISE project export and import, ISE as the oracle and XST as the
  language's reference. Tests: docs (the Silinx toolchain's section found by its new headings).
