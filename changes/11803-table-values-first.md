In short:

- **A truth table that is too large is refused at once:** a file of a few KB that names 1000 outputs of 16 inputs took about 2 GB of memory before its error was said.

In detail:

- **The number of values looked at before the columns are filled (#11803):** a table of more than 2^21 values keeps only the rows its file gives, in the editor, Try it, the HDL, live sharing and the
  MCP's tools. The error is the same as before.
