In short:

- **A program or a constraints file renamed stays its device's:** the bench follows the new name. Before, a microcontroller's next build could take another
  program of its folder, without a word, and an FPGA beside another device lost its pins.

In detail:

- **A renamed file followed on the bench (#11753, #11754):** the program a microcontroller runs, a device's constraints file and a Zynq's PS program and register map
  follow their file's rename, or their folder's, alone and beside other devices, in the page and by the MCP server's `rename_file`, by the same function, as one step
  of Undo. A file's rename that the bench or a drawing names is written as one noted change: one that a stop leaves halfway is finished, or taken back, at the
  project's next opening. In a project shared live, an editor's rename has it done by the owner's page.
