In detail:

- **Live sharing: a version restore an editor asks for untrusts the project (#6238):** the owner's restore of an
  editor's request (the page's and share_project's) marks a trusted shared project untrusted (changed by an editor)
  before it writes, as an editor's edits do: Xilinx ISE, Vivado and programming wait until the owner trusts it again.
  A request to save a version writes nothing to the project's files and is as before.
- **Live sharing: a new file another spelling of one on the disk is that file (#6240):** an editor's new
  `src/COUNTER.vhd` in a project with `src/counter.vhd` is a change of that file at the owner's: refused when that one
  is not an editor's to change (a drawing's generated HDL, a drawing edited live, a file not shared), else written as
  the disk spells it; a rename that only changes the case keeps the file.
