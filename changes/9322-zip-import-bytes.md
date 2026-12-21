In short:

- **Browser edition, Import Project…:** pictures and other binary files are imported whole into a workspace folder (the
  browser's own storage leaves them out, and says so), and the logic analyzer's settings are kept.

In detail:

- **Browser edition: an imported zip's binary files and sources not in UTF-8 keep their bytes (#9322):** they were written
  as text, a picture destroyed with no warning. In a workspace folder they are now what the zip has, as with the local
  server; in the browser's own storage, which keeps text only, a binary file is left out and the console says so.
- **Browser edition: an imported project keeps its `capture` and the fields of a newer Silinx (#9331):** both were dropped,
  unsaid. A `capture` that is not a logic analyzer's settings is dropped with a warning; the paths and the trust stay checked.
