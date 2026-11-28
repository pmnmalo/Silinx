In short:

- **Rename…:** a document opened while a rename is still ending stays in front; the rename no longer brings the one in
  front before it (the Design Summary) back over it.

In detail:

- **The document in front after a Rename… (#6006):** the reload that ends a rename has the project's new files a while
  before it ends, and `web/js/rename.js` then brought the document in front when the rename began back to the front,
  over one opened meanwhile (the nightly's Edit ▸ Undo / Redo UI test opened top.vhd and found the Design Summary in
  front). A document brought to the front during the rename (its `silinx:doc-activated`, not the rename's own reopening)
  now stays in front, the renamed file's editor reopened behind it. Tests: the UI's rename-front (failing on the old
  code), both interfaces, with no warnings.
