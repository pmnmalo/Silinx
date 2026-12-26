In detail:

- **A device's own Build chooses as Build All does (#7899):** on the local server it had a chain of tests of its own on the
  device's architecture. It reads Build All's table now, so a new architecture is one row there. Nothing changes for the user.
