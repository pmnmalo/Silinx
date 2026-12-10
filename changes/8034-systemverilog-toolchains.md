In short:

- **SystemVerilog and the toolchains:** a `.sv` source is implemented by the Silinx toolchain on every family, by
  Vivado and by Quartus; an ISE project's export says ISE reads none of it.

In detail:

- **SystemVerilog by toolchain (#8034, its third phase):** the Silinx toolchain synthesizes a project's `.sv` source
  on every family of its lists (Silinx's front end reads it, Yosys gets its flat SystemVerilog); Vivado reads it with
  `read_verilog -sv`, Quartus as `SYSTEMVERILOG_FILE` (as before). Xilinx ISE reads no SystemVerilog: its run refuses a
  design's `.sv` source before anything is made (*src/top.sv: SystemVerilog, which Xilinx ISE does not read (XST,
  ISim); the Silinx toolchain and AMD Vivado do*), and Export Project to ISE (the interface's, the browser edition's
  and the MCP's `export_project`) says it in its warnings, the file kept and listed as Verilog. Tests:
  test/open-flow-sv.test.js (a SystemVerilog design synthesized on the Basys2, the Nexys3, the iCEstick, the ULX3S,
  the Tang Nano 9K and the Basys 3, its exact warnings), test/impl.test.js (ISE's refusal),
  test/mcp-ise-array.test.js and test/xise-import-device-folder.test.js (the export's warning); the specification
  (docs/PROJECT.md).
