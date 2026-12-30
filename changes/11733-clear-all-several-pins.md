In short:

- **I/O Pin Planning's Clear All** works in a constraints file with a property given to several pins, as
  `NET "led<*>" SLEW = SLOW ;`: it was refused and no pin was cleared.

In detail:

- **Clear All, and `pin_planning`'s `clear`, in a file with a line of several pins (#11733):** every port goes off its pin and the
  line with a wildcard or a whole bus's name stays, in a UCF, an XDC, an LPF, a CST, a QSF and a PDC. Since a file is edited in place
  (#10805), the change took that line away too and was refused. The interface's tests follow the file edited in place: a name that
  is no port of the top keeps its line as written, and Check Constraints says it.
