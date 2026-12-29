In short:

- **A board copied on the bench has its own files**: its folder holds its own copies of the original's sources, constraints and
  program, so that a change made in one board is no longer a change in the other.

In detail:

- **A device copied on the bench is a device of its own (#11299)**, by Copy and Paste and by the MCP's `edit_circuit` `copy`: named after
  the original (`basys2_2`), its files copied to its folder and put in the project as the originals are, its settings and its
  drawings naming its own files. The copy named the original's constraints and program, so that its I/O Pin Planning wrote the
  original's file. The Library's modules stay shared; what was built is built again. The console names the files copied, and one Undo takes
  them away with the device. A device cut and then pasted is that device again; one pasted in another project is its board alone.
