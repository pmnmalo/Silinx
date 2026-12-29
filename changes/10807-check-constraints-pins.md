In short:

- **Check Constraints finds more mistakes:** a pin the package does not have, in every format, and in an XDC the same mistakes as in the others.

In detail:

- **A pin is checked against its package's own pins (#10807)**, by Check Constraints and `pin_planning`: `ZZ9` on a CP132 passed, as its name has the right form.
  A pin of the package that is no user I/O (a transceiver's, a Zynq's PS's, a supply's) is a warning; `pin_planning` checks the pins it moves alone.
- **An XDC is checked as the other formats (#10807)**: a pin given to two ports, an I/O standard or a drive the family does not have, a standard
  of another voltage than the pin's bank, the ports with no pin. Only its syntax and its names were.
- **A whole bus given a pin (`LOCATE COMP "led"`) is warned of (#10807)**: a pin goes to one bit.
