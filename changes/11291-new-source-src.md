In short:

- **A new or imported source of an FPGA goes to its folder's `src/`, beside other devices too**, as when it is alone. Files already in the
  project stay where they are.

In detail:

- **New Source, Import Files, and the MCP's `new_source` and `import_source`, on a bench of several devices (#11291):** an FPGA's sources go to
  `<device>/src/`; they went to the top of the device's folder, next to its `src/`. A processor's stay at its folder's top, where its
  sketch and its `main.py` are.
- **A second device's first source goes to its own folder (#11539):** with one device having files and another none, the MCP's `new_source`
  for the other wrote in the first one's folder (`nexys3/fpga/b0.vhd`), and said nothing of it.
