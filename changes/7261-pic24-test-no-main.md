In detail:
- test/mcp-system-pic24.test.js expects no main.c made from a PIC24 node's drawings (Fixes #7261): the generated program was retired by #7197 (the user's, set as its top), the test, broken on main, still expected one.
