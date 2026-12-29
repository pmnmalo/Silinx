In detail:

- **The XDC, PDC and QSF readers take whole Tcl commands (#10805)**, to their closing bracket, over several lines: `commandsAt` gives an
  XDC text's commands with their places. An XDC's statements have their line, and a QSF's clock keeps its duty cycle when it is written.
- **`checkUcf` takes the package's pins (`pinNames`, #10807)** and refuses a pin that is none of them.
- **`boardAutoAssign` leaves out the pins other nets keep (`kept`, #10808).**
