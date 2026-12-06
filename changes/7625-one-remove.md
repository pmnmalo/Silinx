In short:
- A module's menu has one Remove: it asks whether to keep the files or delete them. On a Library module's use (under a device, a chip on the bench), Remove takes it out of that place only; on the Library's row, out of the project and of every place that uses it, each use named first.

In detail:
- One Remove in place of Remove from Project and Remove and Delete Files… in every source's menu (the Design pane's rows and badges, the drawings', the Files view's, Simulate's tree, a selection's): its question keeps the files (Remove from Project, the default) or deletes them (Remove and Delete Files), or Cancel; the Delete key asks the same (#7625).
- A Library module's use removed from its place alone, asked nothing, one Undo: a device's listing dropped, a chip on the bench deleted, a device's top unset; an instance in another module has no Remove. Its Library row's Remove names every use above the question ("bool is used 3 times: as xc3s250e's top, as F2's top, as U2 on the bench.") and removes those on the bench with it (core/module-remove.js) (#7625).
- MCP: remove_from_project's `place` (a Library module's use: a device's id, a bench chip's label) and `files` (keep, delete); a Library module removed from the project takes its uses on the bench with it, its message naming each first (#7625).
