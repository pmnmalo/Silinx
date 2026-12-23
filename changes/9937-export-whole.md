In short:

- **Export Project (.zip)… of a project being changed:** the zip no longer fails, nor misses a file, when a file is moved,
  deleted or saved while the project is read.
- **Pictures and other binary files in a workspace folder:** the browser edition exports them as they are; they were
  damaged in the zip.

In detail:

- **A project exported as it is at one moment (#9937):** the zip's files were listed, then read one at a time: one moved
  into a folder already listed was left out with no word, one deleted failed the export ("internal server error"). The
  project is read as for its versions (#9931): again, a few times, when its files or its description changed meanwhile,
  then refused, saying what changed; a file that is there and cannot be read is said by its name. So do the MCP's
  `export_project`, `link` and `share_project`; a file `share_project` cannot read is left out as before, now with a warning.
- **The browser edition's export of a workspace folder (#10084):** it reads the folder again, no longer giving a file as it was when
  last read, and writes each file byte for byte, as the local server does: a picture, a source in Latin-1 or a byte order
  mark went out changed.
