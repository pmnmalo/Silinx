In detail:
- A single device project's node is a System's node like any other, named by its device's folder: a Zynq board's PS program is in that folder's `ps/`, built in `build/nodes/<id>/ps/`, its messages say "System node <id>"; the Design pane's PS row and its Compile PS Program find it there. A project of before not moved yet keeps its `ps/` at its root (#7200, step 3).
