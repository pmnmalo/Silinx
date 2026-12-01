In detail:

- **The bench's save checks that it changed meanwhile (#6655):** a System's bench (its storage) is written over the
  bench the Circuit editor read only, as the System editor's save was (#5915): changed meanwhile by the MCP, another tab
  or a contribution, it is not written, said in the console, the document still to save; saved again, written. A node's
  settings changed in its Properties (written at once) are checked the same way.
