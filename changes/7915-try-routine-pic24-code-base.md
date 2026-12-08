In detail:

- **Try it a PIC24's assembly routine (#7915):** its routines are again its code labels: the code's start is the linker's
  (`LINK.CODE_BASE`, 0x100 since XC16's layout, #7895), no longer 0x200, under which no label was code and Try it offered
  none and refused every one (`core/try-routine.js`). Tests: try-routine's PIC24 tests pass again.
