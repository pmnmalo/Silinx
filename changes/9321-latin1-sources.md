In short:

- **A source saved in Latin-1** (as ISE and older Windows editors save it) shows its accents and keeps them: saving it, Rename
  Module or a signal's rename no longer replace them.

In detail:

- **Latin-1 sources in the editor (#9321):** a source that is not UTF-8 was shown with each accent replaced, and the first
  save wrote it so. It is now read with its accents and saved in the encoding it has. A character that Latin-1 does not have
  makes the file UTF-8, its accents kept, and the console says so. The MCP's `read_file` and `write_file` do the same.
- **Latin-1 sources rewritten by a command (#9326):** Rename Module, a drawing's signal renamed, Duplicate, Make Local Copy
  and another board's values in the top's generics wrote such a source back as UTF-8 with each accent replaced. They now
  change only what they rename or set, every other byte as it was, in the MCP's tools too.
