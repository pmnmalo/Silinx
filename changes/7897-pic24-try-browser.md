In short:

- Try it on a PIC24's C function works in the browser edition: its program is built in the page by Silinx's XC16.

In detail:

- **Try it a PIC24's C in the browser edition (#7897):** the code editor's Try it builds the node's program with its
  caller in the page, by Silinx's XC16 in its Web Worker (the one Build uses, #7813), and calls the function on the
  emulated PIC24 (`core/xc16-open-build.js` buildPic24Try, `web/js/try-routine-ui.js`). Its result, globals, pins and
  cycles are the local server's. Before this, it said that XC16 was not in the browser. The Call button's title no
  longer says "on the local server". Docs: SYSTEMS.md, the user guide's Systems page. Tests: xc16-open-build
  (buildPic24Try: the server's results and cycles, an error by file and line); UI try-c-pic24 (the browser edition, in
  English and Portuguese).
