In short:
- A module dragged onto the bench's row in the Design pane is placed on the bench as a chip at once, with no menu; to move a module to the bench, use Move to ▸ in its row's menu.

In detail:
- A module dropped on the bench's row always places its virtual chip on the bench (#7801, the maintainer's): no menu of Move to the bench / Place on the Bench as a Chip (#7603), its files where they were; Move to ▸ the bench stays in the module's row's menu. A drop on a device's row keeps its menu (a Library module: Move vs List in Its Modules). The unused translation removed; the user's guide (designing.md). Tests: UI design-modules, bench-rows, one-tree-fixes (no menu, the chip placed, the module's file where it was, no warnings).
