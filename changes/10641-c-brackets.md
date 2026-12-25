In short:

- **Silinx HLS:** a C or C++ source being typed, `int main() {` with no `}` yet, is told so at once: checking it no
  longer runs without end.

In detail:

- **Silinx HLS: a bracket that matches none is an error, not a check that never ends (#10641):** a C++ source with a
  bracket not closed yet, or a C one with a struct's, was checked for ever; a `}` too many, or a file ending at `namespace`
  or `template<typename T`, threw a JavaScript error. Each has its error at its place now ("'{' is never closed: '}' expected
  before the end of the file"). A long source (nested parentheses, many statements) is read in a time in proportion to its
  length: 40 000 nested parentheses, refused past 256 levels, take 0.06 s, not 6 s.
