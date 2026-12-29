In detail:

- **The stopped server's test and git's variables (#11582):** `test/server-stopped.test.js` and the program it runs take a git hook's variables out as
  every test that makes a repository does (#10549), so the check of it passes on `main` again.
