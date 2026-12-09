In short:

- A single device's project laid out at its root moves into its device's folder when it opens, whatever its format,
  a version of it kept first; there is one layout.

In detail:

- **One layout (#7925, the maintainer's decision, replacing #7013's two):** a single device's files are always in its
  device's folder; the `SILINX_DEVICE_FOLDERS` switch and the test pages on the root's layout are gone. A project of any
  format whose one FPGA's constraints file sits at its root (made where the device folders were off) moves into its
  device's folder when it opens, in the local server, the browser edition and the MCP, a version of it kept first; a
  move that fails is undone, the project left as it was, and the console says why in an ERROR line.
