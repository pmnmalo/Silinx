In detail:

- **MicroPython's Program, a file name of any characters (#8990):** a file written over the raw REPL is named in the
  command by a literal of printable ASCII: a newline, a control character or a letter beyond ASCII in its name is
  escaped (`\x0a`, `\xe7`, `π`), no longer cutting the command short nor sent as bytes the board misreads.
