In detail:

- **The test rig's runner (#1830):** `scripts/rig.mjs` builds each example, programs it on a board of the rig by its serial
  number and compares its serial output with Try it's run of the same text, through the functions of Build All, Try it, Program
  All and the serial terminal. The rig is described on its own computer (`~/.silinx/rig.json`, never committed), and the
  report has no serial number, port or folder. A dry run uses simulated boards (right, wrong, silent, absent, hanging).
  Tried on simulated boards only, no real one yet. `docs/TEST-RIG.md` describes it.
