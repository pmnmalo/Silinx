In short:
- Every project is a bench, `bench/bench.circ.json`, where its circuit is assembled, tested and experimented with, as on a real lab bench. The Design pane's top row is the project, named after it: its [Circuit] badge opens the bench, and its menu is the project's. A Circuit project has no Design device: its modules are under the project's row. An FPGA Board project's bench holds its board.

In detail:
- A new Circuit project is made with its bench, a breadboard and its supply; a new FPGA Board project's bench holds its board's part. A copy of an example gets one too, and so does a project of before when it opens, its version kept first (before-migrate), unless it is untrusted (#6834).
- The Design pane's top row is the project's bench, in every mode: a Circuit project's modules under it, an FPGA Board project's device row under it, a System project's boards under it. The bench is not a module, no HDL is made from it, and an ISE export leaves it out (#6834).
- Change Mode carries the bench along: Circuit → Board places the board on it, Board → Circuit takes the board off (said), and Board → System makes it the System's bench, keeping its parts (#6834).
- A board alone on a bench is no longer said to join nothing: it works on its own (#6834).
- A project made from an example opens on its top's circuit, else on its bench (#6834).
- The MCP: `new_project` gives the bench (`data.bench`); `project_info`'s tree has it as its top row, named after the project (#6834).
