In short:

- **Undo** gives a deleted picture or a source in Latin-1 back as it was: its bytes were replaced.

In detail:

- **Undo and Redo byte for byte (#9291):** a file that a command deleted or wrote over, and whose text does not give its
  bytes back (a picture, a firmware, a source in Latin-1, one with a byte order mark), is kept as its bytes and written
  back as them, on the local server and in a workspace folder. In a project shared live, such a file comes back whole, or
  the Undo is refused if someone changed it since; it is never merged as text.
