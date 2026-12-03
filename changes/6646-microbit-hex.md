In short:

- A micro:bit's program goes onto the real board: Build makes its .hex (MicroPython with its program and files), and
  Program copies it to the micro:bit's MICROBIT drive.

In detail:

- **The micro:bit's .hex for its USB drive (#6646, phase 4).**
  - **The firmware:** core/microbit-firmware.js pins the micro:bit Foundation's MicroPython v2.1.2 firmware (its .hex:
    its URL and SHA-256, PINNED for the monthly Pins workflow; MicroPython and CODAL MIT, Nordic's SoftDevice and MBR
    in it under Nordic's 5-Clause licence). Silinx does not ship it: server/microbit-firmware.js downloads it once,
    checks it and keeps it in ~/.silinx/microbit/, and serves it to the page at /vendor/microbit/<file>.
  - **The .hex:** core/microbit-hex.js reads the firmware's flash-regions table (its file system at 0x6D000 to
    0x73000) and writes a node's files into the file system in microbit-fs's format: 128-byte chunks, the persistent
    page marked. It reads them back, and refuses a name too long, an empty file, no room left and files there already.
  - **Build:** core/microbit-build.js makes `<id>/build/<id>.hex`, the program as main.py and its folder's files under
    their names, refusing a file in a folder. It runs on the local server and in the page. Build All includes
    micro:bits too. The build plan says built, not built or out of date (its programmer `microbit`). The memory report
    counts the files against the file system's 20 KiB.
  - **Program:** server/microbit-drive.js copies the .hex to the MICROBIT drive (DAPLink's DETAILS.TXT; SILINX_MICROBIT
    for the tests), with how to copy it by hand when none is mounted; the browser edition says so too. The Implement
    tree's Program is off until the .hex is built, its tip the plan's (the board row's too), and the plan is asked
    again after a Build.
  - **The MCP:** run_process firmware and program_board.
  - **Notices:** NOTICE and THIRD-PARTY-NOTICES.md (micropython-microbit-v2: MIT AND LicenseRef-Nordic-5-Clause, its
    texts in scripts/licences/). docs/SYSTEMS.md.
- Tests: microbit-hex (its chunks against microbit-fs's own test data: a chunk one byte short, a full chunk that takes the
  next, just over one; the firmware's regions; files read back; the errors; a node's Build; its plan), mcp-microbit-hex
  (Build, its memory, its plan's state; program_board onto a drive, none mounted, not built), the UI test microbit-build
  (Program off, Build's lines, the .hex, Program on, Portuguese), third-party.
