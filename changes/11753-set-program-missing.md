In short:

- **A microcontroller whose program is gone from its folder says so:** when the program set as its top was renamed or deleted
  outside Silinx, Build, a simulation and Program name it, and no longer take another program of the folder in its place.

In detail:

- **The program set as a device's top, not in its folder (#11753):** Build, Build All, Try it, Simulate Bench, Program, grading and
  the MCP server's tools refuse it by its name, with what to do. Before, the first program of the folder was built into the missing
  one's firmware, with no warning, or the earlier firmware was run or programmed. In Build All and Program All the other
  devices go on.
- **A device that never had a program set (#11753)** finds its program as before.
