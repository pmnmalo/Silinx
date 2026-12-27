In short:

- **On a bench of several devices, each FPGA has its own logic analyzer**: its settings, its capture read from its own board, and its
  last capture, in its own processes on the Implementation tab.

In detail:

- **The logic analyzer of a bench's FPGA (#11281):** Analyze Design Using the Logic Analyzer, Logic Analyzer Settings and View the Last
  Capture, as alone. The settings are on the bench, beside the device's constraints, and follow the device; a change to them puts
  its build out of date, and no other's.
- **Its board is the one its USB id or serial number says (#11281)**; when it is not connected, or two could be it, the capture says so
  and reads none.
- **A single device's settings moved from silinx.json to the bench (#11281)** when the project opens, its version before kept. In a
  project of several devices, the settings of silinx.json went into every FPGA's build: they are no longer read, and each
  device has its own.
- **MCP (#11281):** `capture_settings` and `capture` take `node`.
