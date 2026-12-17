In short:

- **Merge Contribution…: one chooser:** the contribution's folder or its .zip is chosen with one **Choose…** button
  (Folder… or .zip file…), or dropped on the Contribution row, as in Import Project…; the window says the Silinx
  project it found, and refuses anything else before the comparison.

In detail:

- **Merge Contribution…'s one Contribution: row (#8841):** the two pickers ("Contribution folder:" and "or .zip file:")
  made Import Project…'s chooser (`web/js/project-chooser.js`, its zip's entries read by its `zipNames`, shared with
  Import Project…): a Choose… button with Folder… and .zip file…, the row a drop target for a folder or a .zip, what was
  chosen shown beside it. The contribution's Silinx project found as Import Project… finds a project
  (`core/project-merge.js` contributionProject, on detectProject), shared by the window and contributionOf (the server's,
  the browser's and the MCP's merge): an ISE, Vivado or Quartus project, none, two Silinx projects side by side, or a file
  that is no .zip refused in the window and the console, Compare disabled. The MCP's `contribution` tested with a folder.
