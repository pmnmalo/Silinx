In detail:

- **One table of tests for the places a project is kept in (#9761, step 1):** creating, opening, saving, renaming and
  deleting a project or its files, a name in another case, bytes that are not UTF-8, two writers and a step that fails
  halfway are tried on the local server's disk, the browser's storage and the folder the user picks
  (`test/stores-table.test.js`). The 23 differences between them are listed there, each with what every place gives
  today; nothing of the product changes.
