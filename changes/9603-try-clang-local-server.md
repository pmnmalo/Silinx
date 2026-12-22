In short:

- Try it of an STM32's C function or assembly routine works again in Silinx run on your own computer.

In detail:

- **Try it of an STM32's C function or assembly routine on the local server (#9603):** the code editor's Try it could
  not load clang ("Failed to fetch dynamically imported module"): it looked for it where only the browser edition has
  it. The page now reads it from the server, the installed package or the copy the server downloads once for its own
  builds.
