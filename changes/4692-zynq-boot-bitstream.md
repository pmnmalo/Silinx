In short:

- **A Zynq board started from an SD card with its programmable logic:** `BOOT.bin` now also holds the device's bitstream, when it is up to
  date: the board configures its programmable logic, then starts the program. Up to designs of some 2,500 LUTs. Not yet tried
  on a real board.

In detail:

- **The bitstream in a Zynq's boot image (part of #4692):** Compile PS Program puts the device's bitstream, packed (micro80's 2 MB in
  14 KB), in `BOOT.bin`, and
  the first stage configures the PL through the PCAP before the program starts, its resets held and its level shifters closed
  until it is done. Only a bitstream made from the sources of now: a Zynq alone on its bench now keeps the record of what it
  was built from (`build/built-from.json`), as a device of several did, and its Generate Programming File takes the `BOOT.bin` of
  before away. A bitstream missing, out of date, of another device, encrypted or too large is left out, a warning
  when the program uses the PL. In the local server, the MCP's `run_process` ps and the browser edition alike.
