In detail:

- **web/js/app.js in four modules (#10853):** Cut, Copy, Paste and Delete (`web/js/edit-clip.js`), the open documents
  (`web/js/documents.js`) and a text file's document (`web/js/text-doc.js`) out of `web/js/app.js`, which still exports
  them: 600 lines instead of 994. Moved as they were: nothing changes in use.
