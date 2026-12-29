In short:

- **Live sharing:** a source that an editor removes from the shared project and adds again at once is back in the project;
  the second change could be lost when the owner's side published the project at the same moment.

In detail:

- **An editor's change of the project's description made on its own last one (#11495):** the shared description could go back to
  the owner's older one, published at the same time as an editor's change; the editor's next change was then made on that
  older one: the same source added again was taken as there already and never sent, and another source added would have undone the
  change before. The editor's side now keeps its own description until the owner's next publishing answers it (the proposals
  received taken out of the document in the same update); with an owner of an older Silinx, as before.
