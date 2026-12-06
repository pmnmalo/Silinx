In short:
- A drawing removed from the project and added back from the Files view brings its HDL file back with it: no more [No HDL] on its module, in a device's folder or in the Library.

In detail:
- Add to Project of a drawing (the Files view's, Add to Project…'s, the MCP's add_to_project) adds the HDL file it is linked to as well, when that file is in the project folder and out of the project (#7530): Remove from Project took them both, and the drawing alone back found its module defined by a file out of the project, an HDL clash ([No HDL] on its rows, under each device that uses it, on its instances and on the Library's row). The console says both (`… and its HDL file … added to the project.`, in Portuguese too); core/project-entries.js addToProject's `hdl` and drawnHdlOf.
