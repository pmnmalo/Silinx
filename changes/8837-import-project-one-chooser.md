In short:

- **Import Project…: one chooser, the format found:** the project's folder or its .zip is chosen with one **Choose…**
  button (Folder… or .zip / .xise file(s)…), or dropped on the Project row; there is no Software row any more: Silinx
  finds the format in the files and says what it found; the project's name is made from it.

In detail:

- **Import Project…'s one Project: row (#8837):** the two pickers ("Project folder:" and "or .zip file:", Xilinx ISE's
  "or .zip / .xise file(s):") made one row, a Choose… button whose menu opens the folder's picker or the files', the row
  a drop target for a folder (read through its entries) or a file; what was chosen shown beside the button, the name
  made from it (`web/js/project-chooser.js`, `web/js/dropped-entries.js`).
- **The import's format found in the files (#8837):** no Software: row on Import Project…; `core/project-software.js`
  detectProject, shared by the dialog and the MCP's `import_project`: silinx.json (Silinx), a .xise (Xilinx ISE), a
  .xpr (AMD Vivado, not yet), a .qpf or .qsf (Intel Quartus, not yet); none refused with what it looks for; two ISE
  projects side by side refused; a silinx.json taken over a .xise, and said, by the import too (it took the .xise
  before); a refusal in the console, Import disabled. `import_project` takes an optional `format` that wins.
