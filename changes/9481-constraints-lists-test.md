In detail:

- **Tests (#9481):** the list of the constraints formats that keep attributes of their own (LPF, PDC, CST, CCF, `nextpnr-ports.js`) is a
  subset on purpose in `test/constraints-ext-lists.test.js`, and a test checks it is all of them; every pull request runs that file now
  (`REPO_WIDE`).
