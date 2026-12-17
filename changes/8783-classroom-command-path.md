In detail:

- **Classroom grading runs git and gh by their programs' paths (#8783):** found through PATH alone
  (server/exe-path.js's commandPath, #8726), so on Windows a program of the current folder is never run in their place;
  one not installed is said.
