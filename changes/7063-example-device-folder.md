In detail:

- **A project made from an FPGA example in its device's folder at once (#7063, part of #7013):** New Project, the browser
  edition and the MCP's `new_project_from_example` copy an FPGA example's files into its device's folder (`basys2/`,
  another board's, a chip's part with no board), its drawings' links following and its bench's part named by it, with
  no version of before kept: it is not moved again on its first opening. Circuit, System and processor board examples
  as they are. The product's, as the rest of #7013 (`SILINX_DEVICE_FOLDERS`).
