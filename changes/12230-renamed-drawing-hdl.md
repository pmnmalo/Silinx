In short:

- **A drawing changed while it is being renamed:** its HDL file is made from it as it is then. Before, another program's change, or an
  editor's in a shared project, was in the renamed drawing and not in its HDL file until the next run.

In detail:

- **A drawing renamed as it changes (#12230):** after Rename, Rename Folder and the MCP's `rename_file`, the drawings that moved are checked
  against their HDL files, as at a run: one that another program or an editor of the shared project changed meanwhile has its HDL made
  again, and the console says so. The random search of live sharing's races now has the app's own check of the drawings. A drawing
  with errors is said there, its HDL file left as it was. Of two drawings with one HDL file, none is said changed outside Silinx when nobody
  changed it.
