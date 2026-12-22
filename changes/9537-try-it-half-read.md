In short:

- **Try it** no longer restarts by itself just after it starts, letting go a button held on the board, when nothing in the
  design changed.

In detail:

- **Try it takes the design once the project is read (#9537):** started while the page read the project again (a file
  changed outside Silinx a moment before), it noted the design with its sources read and its drawings' HDL not made yet,
  took the rest for a change and ran again ("the design changed: run again."), its switches and buttons as at reset. It
  now waits for the reload, as it starts and before it says that the design changed; a real change still runs again.
