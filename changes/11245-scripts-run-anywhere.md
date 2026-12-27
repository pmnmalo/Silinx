In detail:

- **Ten scripts that did nothing on Windows, or from a folder with a space in its path (#11245):** the site's documentation, the
  documentation's screenshots, the circuit examples' benches, XC16's fixture and the synthesis's studies (`scripts/`) know there too that
  they are the program run. A repository-wide test keeps the old comparison out.
