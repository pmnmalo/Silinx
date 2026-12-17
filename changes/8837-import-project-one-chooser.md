In short:

- **Import Project…: one chooser:** the project's folder or its .zip is chosen with one **Choose…** button (Folder… or
  .zip file…), or dropped on the Project row; the project's name is made from it.

In detail:

- **Import Project…'s one Project: row (#8837):** the two pickers ("Project folder:" and "or .zip file:", Xilinx ISE's
  "or .zip / .xise file(s):") made one row, a Choose… button whose menu opens the folder's picker or the file's, the row
  a drop target for a folder (read through its entries) or a file; what was chosen shown beside the button, the name
  made from it; the import itself unchanged (`web/js/project-chooser.js`, `web/js/dropped-entries.js`).
