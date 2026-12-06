In short:
- The bench's row in the Design pane no longer ends with "(bench.circ.json)": hover it to see its file. In a multi-device project it has its Add button too, adding a source at the bench.

In detail:
- The bench's row (the project's, the Bench's, #6834) names no file (#7593, the maintainer's, after #7576): its bench's file is its tip; the tasks' trees (Simulate, Emulate, Implement) as before. Its [Add Source], the bench's own modules (#7427), in a multi-device project and a processor board's single device project too, as a single FPGA's had it: Add Source at the bench, its Location the root's src/ (#7592).
- The UI test design-system-groups reads New Source's Location from its list and its language from More options (#7608, after #7592).
