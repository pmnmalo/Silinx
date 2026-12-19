In detail:

- **Trusted Types, the dynamic code (#7168, phase 4):** the code Silinx runs of a string, the compiled simulator's
  JavaScript, the iCE40's nextpnr bundle and the compilers' tools' modules (avr-gcc, msp430-gcc, XC16), goes through the
  pages' Trusted Types policy (`core/trusted-types.js`, `scriptFunction(…)`: an indirect `eval` of a TrustedScript,
  as `new Function` takes none but a default policy's), taken for its caller, never for its content;
  `test/trusted-types.test.js` lists those callers and checks that no other `new Function`, `eval` or string timer is
  left in `web/` and `core/`. `'unsafe-eval'` stays where that code runs (SECURITY.md).
