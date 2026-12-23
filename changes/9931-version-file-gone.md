In short:

- **Versions of a project being changed:** a version is no longer lost, nor kept without one of the project's files, when
  a file is moved, deleted or saved while the project is read.

In detail:

- **A project read whole for its versions and Merge Contribution (#9931):** a file that went away between the project's
  list of files and its own read failed the whole version ("internal server error"), and one moved into a folder already
  listed was left out of it with no word. The project is read again, a few times, when its files (their sizes and dates)
  or its description are not the same after the read as before it, a build's outputs apart, then refused, saying what
  changed; a file that is there and cannot be read is said by its name. A version saved on its own that is refused so is
  tried again later, and a project of before is migrated at its next opening, never without its version. The browser
  edition's workspace folder the same, where a file that is not UTF-8 text whose bytes could not be read was kept as its
  text decoded.
