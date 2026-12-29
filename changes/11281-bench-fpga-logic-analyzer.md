In short:

- **On a bench of several devices, each FPGA has its own logic analyzer**: its settings, its capture read from its own board, and its
  last capture, in its own processes on the Implementation tab.

In detail:

- **The logic analyzer of a bench's FPGA (#11281):** Analyze Design Using the Logic Analyzer, Logic Analyzer Settings and View the Last
  Capture, as alone. The settings are on the bench, beside the device's constraints, and follow the device; a change to them puts
  its build out of date, and no other's.
- **Its board is the one its USB id or serial number says (#11281)**; when it is not connected, or two could be it, the capture says so
  and reads none. After a pull or a merge that changed the devices' names, its board is asked for again: never another
  device's.
- **An older project's settings put on its bench (#11281)**, from silinx.json, when it opens, its version before kept: a single device's
  on that device; in a project of several devices, whose every FPGA was built with them, on every FPGA, each its own from then on,
  so the builds are the same as before.
- **MCP (#11281):** `capture_settings` and `capture` take `node`.
