In short:

- **Export Project to Xilinx ISE:** the zip no longer carries Petri nets, circuits, stimulus files, labs and exercises,
  which only Silinx reads.

In detail:

- **The Xilinx ISE export leaves out every file only Silinx reads (#10553):** a Petri net, a circuit, a stimulus file, a
  System document of before, a lab and an exercise went into the zip, and the bench too in the browser edition, which had a
  list of its own; one list now (`core/project-software.js` `SILINX_ONLY`), for the server and the browser edition. The HDL
  the drawings generate is exported as before.
