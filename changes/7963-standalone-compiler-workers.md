In short:

- **The browser edition builds C again:** a PIC24's, an Arduino sketch's and an MSP430's program is built in the page
  again. Their compilers' workers no longer stop at start with "Cannot use 'import.meta' outside a module", so Try it on
  a PIC24 example's bench builds its firmware and runs.

In detail:

- **The browser edition's compiler workers start (#7963):** the standalone build bundles each worker as ESM and the page
  starts it from a Blob as a classic worker (#512). The XC16, avr-gcc and msp430-elf-gcc drivers name `import.meta.url`
  on Node only, yet in a classic script it is a syntax error that stopped the whole worker. The workers' bundles now
  define it as the worker's address (`scripts/build-standalone.mjs`). The local server's page, which starts them as
  module workers, was not affected. Test: standalone (every embedded worker parses as a classic script, the compilers'
  start from file://).
