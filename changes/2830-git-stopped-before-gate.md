In short:

- **Git:** a Pull, a Merge Branch… or a Switch Branch… that a stop of Silinx cuts short is checked as the project next opens; the
  console says what was left out, or that the project waits for Trust Project.

In detail:

- **A git command cut short (#2830, #3359):** the repository's projects are untrusted until what a Pull, a Merge Branch… or a
  Switch Branch… brought has passed the import gate, if Silinx stops before it. The next opening of one of them runs the gate:
  the projects whose files pass are trusted as before, one with a refused file waits for Trust Project, and no commit or file of
  the user's is undone. The same while another computer's command is under way on a shared folder, which is not finished here.
- A project renamed meanwhile stays as it was: what waits for the check, or for Trust Project, does so under its new name.
